const { expect } = require('chai');
const { ethers } = require('hardhat');
const { time } = require('@nomicfoundation/hardhat-network-helpers');
const snarkjs = require('snarkjs');
const fs = require('fs');
const path = require('path');

const WASM_PATH = path.resolve(__dirname, '../../circuits/build/eligibility_js/eligibility.wasm');
const ZKEY_PATH = path.resolve(__dirname, '../../circuits/build/eligibility_final.zkey');
const SNAPSHOT_PATH = path.resolve(__dirname, './fixtures/snapshot.json');

async function buildZKProofPayload({ holder, merkleRoot, minThreshold, launchScope, recipientAddress }) {
  const input = {
    identitySecret: holder.identitySecret,
    holdingBalance: holder.holdingBalance.toString(),
    pathElements: holder.pathElements,
    pathIndices: holder.pathIndices,
    merkleRoot: merkleRoot.toString(),
    minThreshold: minThreshold.toString(),
    launchScope: launchScope.toString(),
    recipient: BigInt(recipientAddress).toString(),
  };

  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, WASM_PATH, ZKEY_PATH);
  const calldataStr = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  const parsed = JSON.parse('[' + calldataStr + ']');
  const [pA, pB, pC, pubSignals] = parsed;

  const nullifierHash = BigInt(pubSignals[0]);
  const encodedProof = ethers.AbiCoder.defaultAbiCoder().encode(
    ['uint256[2]', 'uint256[2][2]', 'uint256[2]', 'uint256', 'uint256', 'address'],
    [pA, pB, pC, nullifierHash, BigInt(minThreshold), recipientAddress]
  );

  return { pA, pB, pC, pubSignals, nullifierHash, encodedProof };
}

async function expectCustomRevert(txPromise, contractWithErrors, errorName) {
  let reverted = false;
  try {
    const tx = await txPromise;
    await tx.wait();
  } catch (err) {
    reverted = true;
    const expectedSelector = contractWithErrors.interface.getError(errorName).selector;
    const rawData = err?.data || err?.error?.data || err?.info?.error?.data || '';
    const msg = String(err?.message || '');
    const matched =
      (typeof rawData === 'string' && rawData.toLowerCase().startsWith(expectedSelector.toLowerCase())) ||
      msg.includes(errorName) ||
      msg.toLowerCase().includes(expectedSelector.toLowerCase());
    expect(matched, `Expected custom error ${errorName} (${expectedSelector}), got: ${msg}`).to.equal(true);
  }
  expect(reverted, `Expected transaction to revert with ${errorName}`).to.equal(true);
}

describe('VeilFour OpenFour ZK Privacy Modules', function () {
  this.timeout(60000);

  let snapshot;
  let verifier, customData, tradeModule, harness;
  let deployer, feeRecipient, freshBuyerA, freshBuyerB, mempoolAttacker, publicTrader;
  let syntheticToken;
  let privateWindowEnd;
  const launchScope = 12345678901234567890n;
  const clubEpoch = 20261215n;

  beforeEach(async function () {
    snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
    [deployer, feeRecipient, freshBuyerA, freshBuyerB, mempoolAttacker, publicTrader] =
      await ethers.getSigners();
    syntheticToken = '0x0000000000000000000000000000000000004570';

    const Verifier = await ethers.getContractFactory('Groth16EligibilityVerifier');
    verifier = await Verifier.deploy();

    const CustomData = await ethers.getContractFactory('ZKPrivacyCustomData');
    const customDataImpl = await CustomData.deploy();

    const TradeModule = await ethers.getContractFactory('ZKPrivacyTradeModule');
    const tradeModuleImpl = await TradeModule.deploy();

    const Harness = await ethers.getContractFactory('MockOpenFourCoreHarness');
    harness = await Harness.deploy();

    // Clone implementations via EIP-1167 (matching OpenFour production architecture)
    const txC = await harness.cloneModule(await customDataImpl.getAddress());
    const rcC = await txC.wait();
    const customCloneAddr = rcC.logs
      .map((l) => { try { return harness.interface.parseLog(l); } catch { return null; } })
      .find((e) => e && e.name === 'ModuleCloned').args.clone;
    customData = await ethers.getContractAt('ZKPrivacyCustomData', customCloneAddr);

    const txT = await harness.cloneModule(await tradeModuleImpl.getAddress());
    const rcT = await txT.wait();
    const tradeCloneAddr = rcT.logs
      .map((l) => { try { return harness.interface.parseLog(l); } catch { return null; } })
      .find((e) => e && e.name === 'ModuleCloned').args.clone;
    tradeModule = await ethers.getContractAt('ZKPrivacyTradeModule', tradeCloneAddr);

    const now = BigInt(await time.latest());
    privateWindowEnd = now + 3600n;

    const initConfig = {
      verifier: await verifier.getAddress(),
      merkleRoot: BigInt(snapshot.merkleRoot),
      privateWindowEnd,
      launchScope,
      feeRecipient: feeRecipient.address,
      tierThresholds: [100n, 1000n, 10000n],
      tierCaps: [
        ethers.parseEther('0.5'),
        ethers.parseEther('1.5'),
        ethers.parseEther('3.0'),
      ],
      tierFeesBps: [100, 60, 25],
      publicFeeBps: 100,
      lockSellInPrivate: true,
    };

    const encodedCustom = ethers.AbiCoder.defaultAbiCoder().encode(
      [
        'tuple(address verifier, uint256 merkleRoot, uint256 privateWindowEnd, uint256 launchScope, address feeRecipient, uint256[3] tierThresholds, uint256[3] tierCaps, uint16[3] tierFeesBps, uint16 publicFeeBps, bool lockSellInPrivate)',
      ],
      [initConfig]
    );

    await customData.init(syntheticToken, await harness.getAddress(), encodedCustom, '1.0.0');
    await tradeModule.init(syntheticToken, await harness.getAddress(), '0x', '1.0.0');
    await harness.registerSyntheticLaunch(
      syntheticToken,
      'VeilFour 4STOCK Meme',
      'v4STK',
      ethers.parseEther('100000'),
      await tradeModule.getAddress(),
      await customData.getAddress()
    );
  });

  it('allows a fresh wallet with a valid Groth16 ZK proof to buy with Whale 4STOCK VIP fee (0.25%)', async function () {
    const whaleHolder = snapshot.holders[0];
    const { encodedProof, nullifierHash } = await buildZKProofPayload({
      holder: whaleHolder,
      merkleRoot: snapshot.merkleRoot,
      minThreshold: 10000,
      launchScope,
      recipientAddress: freshBuyerA.address,
    });

    const amount = ethers.parseEther('1000');
    const curveQuote = ethers.parseEther('1.0');
    const expectedFee = (curveQuote * 25n) / 10000n;

    const tx = await harness
      .connect(freshBuyerA)
      .buy(syntheticToken, amount, curveQuote + expectedFee, 0, encodedProof, {
        value: curveQuote + expectedFee,
      });
    const receipt = await tx.wait();

    const parsedEvent = receipt.logs
      .map((l) => {
        try {
          return customData.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e) => e && e.name === 'PrivateQuotaConsumed');

    expect(parsedEvent).to.not.equal(undefined);
    expect(parsedEvent.args.nullifierHash).to.equal(nullifierHash);
    expect(parsedEvent.args.freshBuyer).to.equal(freshBuyerA.address);
    expect(parsedEvent.args.tier).to.equal(3n);
    expect(parsedEvent.args.cumulativeUsed).to.equal(curveQuote);

    expect(await customData.nullifierQuotaUsed(nullifierHash)).to.equal(curveQuote);
    expect(await harness.syntheticBalances(syntheticToken, freshBuyerA.address)).to.equal(amount);
  });

  it('rejects non-revert evaluate() cleanly when proof is missing or malformed (OpenFour AGENTS.md rule)', async function () {
    const now = BigInt(await time.latest());
    const baseCtx = {
      token: syntheticToken,
      trader: freshBuyerA.address,
      amount: ethers.parseEther('100'),
      isBuy: true,
      timestamp: now,
      blockNumber: 1,
      remainingForSale: ethers.parseEther('100000'),
      totalRaised: 0,
      curveQuote: ethers.parseEther('0.1'),
      proof: '0x',
    };

    const resEmpty = await tradeModule.evaluate(baseCtx);
    expect(resEmpty.allowed).to.equal(false);
    expect(resEmpty.revertData).to.equal(tradeModule.interface.getError('ProofRequired').selector);

    const resMalformed = await tradeModule.evaluate({ ...baseCtx, proof: '0xdeadbeef' });
    expect(resMalformed.allowed).to.equal(false);
    expect(resMalformed.revertData.slice(0, 10)).to.equal(
      tradeModule.interface.getError('MalformedProofPayload').selector
    );
  });

  it('blocks mempool proof theft when an attacker replays a valid proof from another address', async function () {
    const whaleHolder = snapshot.holders[0];
    const { encodedProof } = await buildZKProofPayload({
      holder: whaleHolder,
      merkleRoot: snapshot.merkleRoot,
      minThreshold: 10000,
      launchScope,
      recipientAddress: freshBuyerA.address,
    });

    await expectCustomRevert(
      harness
        .connect(mempoolAttacker)
        .buy(syntheticToken, ethers.parseEther('500'), ethers.parseEther('1'), 0, encodedProof, {
          value: ethers.parseEther('1'),
        }),
      tradeModule,
      'InvalidProofRecipient'
    );
  });

  it('blocks Sybil multi-wallet quota bypass using the same identity across two fresh wallets', async function () {
    const bronzeHolder = snapshot.holders[2];

    const proofA = await buildZKProofPayload({
      holder: bronzeHolder,
      merkleRoot: snapshot.merkleRoot,
      minThreshold: 100,
      launchScope,
      recipientAddress: freshBuyerA.address,
    });
    await (
      await harness
        .connect(freshBuyerA)
        .buy(syntheticToken, ethers.parseEther('400'), ethers.parseEther('0.5'), 0, proofA.encodedProof, {
          value: ethers.parseEther('0.5'),
        })
    ).wait();

    const proofB = await buildZKProofPayload({
      holder: bronzeHolder,
      merkleRoot: snapshot.merkleRoot,
      minThreshold: 100,
      launchScope,
      recipientAddress: freshBuyerB.address,
    });
    expect(proofB.nullifierHash).to.equal(proofA.nullifierHash);

    await expectCustomRevert(
      harness
        .connect(freshBuyerB)
        .buy(syntheticToken, ethers.parseEther('200'), ethers.parseEther('0.3'), 0, proofB.encodedProof, {
          value: ethers.parseEther('0.3'),
        }),
      tradeModule,
      'NullifierQuotaExceeded'
    );
  });

  it('rejects tampered ZK proofs cleanly without reverting evaluate()', async function () {
    const silverHolder = snapshot.holders[1];
    const { pA, pB, pC, nullifierHash } = await buildZKProofPayload({
      holder: silverHolder,
      merkleRoot: snapshot.merkleRoot,
      minThreshold: 1000,
      launchScope,
      recipientAddress: freshBuyerA.address,
    });

    const tamperedA = [BigInt(pA[0]) + 1n, BigInt(pA[1])];
    const tamperedProof = ethers.AbiCoder.defaultAbiCoder().encode(
      ['uint256[2]', 'uint256[2][2]', 'uint256[2]', 'uint256', 'uint256', 'address'],
      [tamperedA, pB, pC, nullifierHash, 1000n, freshBuyerA.address]
    );

    await expectCustomRevert(
      harness
        .connect(freshBuyerA)
        .buy(syntheticToken, ethers.parseEther('100'), ethers.parseEther('0.2'), 0, tamperedProof, {
          value: ethers.parseEther('0.2'),
        }),
      tradeModule,
      'InvalidZKProof'
    );
  });

  it('locks sells during Private Window and smoothly transitions to open public trading afterward', async function () {
    const whaleHolder = snapshot.holders[0];
    const { encodedProof } = await buildZKProofPayload({
      holder: whaleHolder,
      merkleRoot: snapshot.merkleRoot,
      minThreshold: 10000,
      launchScope,
      recipientAddress: freshBuyerA.address,
    });

    await (
      await harness
        .connect(freshBuyerA)
        .buy(syntheticToken, ethers.parseEther('200'), ethers.parseEther('0.3'), 0, encodedProof, {
          value: ethers.parseEther('0.3'),
        })
    ).wait();

    await expectCustomRevert(
      harness.connect(freshBuyerA).sell(syntheticToken, ethers.parseEther('100'), 0, 0, '0x'),
      tradeModule,
      'SellLockedDuringPrivateWindow'
    );

    await time.increaseTo(privateWindowEnd + 1n);

    await (
      await harness
        .connect(publicTrader)
        .buy(syntheticToken, ethers.parseEther('150'), ethers.parseEther('0.2'), 0, '0x', {
          value: ethers.parseEther('0.2'),
        })
    ).wait();
    expect(await harness.syntheticBalances(syntheticToken, publicTrader.address)).to.equal(
      ethers.parseEther('150')
    );

    await (
      await harness.connect(freshBuyerA).sell(syntheticToken, ethers.parseEther('100'), 0, 0, '0x')
    ).wait();
    expect(await harness.syntheticBalances(syntheticToken, freshBuyerA.address)).to.equal(
      ethers.parseEther('100')
    );
  });

  it('verifies and claims an Anonymous Token-Gated Club Pass without linking main wallet (and prevents double-claim)', async function () {
    const agentHolder = snapshot.holders[3];
    const { pA, pB, pC, nullifierHash } = await buildZKProofPayload({
      holder: agentHolder,
      merkleRoot: snapshot.merkleRoot,
      minThreshold: 10000,
      launchScope: clubEpoch,
      recipientAddress: freshBuyerB.address,
    });

    const [valid, tier] = await customData.verifyClubMembership(
      pA,
      pB,
      pC,
      nullifierHash,
      10000,
      clubEpoch,
      freshBuyerB.address
    );
    expect(valid).to.equal(true);
    expect(tier).to.equal(3n);

    await (
      await customData
        .connect(freshBuyerB)
        .claimAnonymousClubPass(pA, pB, pC, nullifierHash, 10000, clubEpoch)
    ).wait();

    const pass = await customData.clubPasses(clubEpoch, nullifierHash);
    expect(pass.exists).to.equal(true);
    expect(pass.tier).to.equal(3n);
    expect(pass.holderFreshAddress).to.equal(freshBuyerB.address);

    await expectCustomRevert(
      customData
        .connect(freshBuyerB)
        .claimAnonymousClubPass(pA, pB, pC, nullifierHash, 10000, clubEpoch),
      customData,
      'ClubPassAlreadyClaimed'
    );
  });

  it('rejects dirty upper-96-bit recipient payload & curveQuote overflow cleanly without reverting evaluate()', async function () {
    const now = BigInt(await time.latest());
    // 352-byte payload with non-zero bits above 160 bits in the 6th word
    const dirtyProof = ethers.AbiCoder.defaultAbiCoder().encode(
      ['uint256[2]', 'uint256[2][2]', 'uint256[2]', 'uint256', 'uint256', 'uint256'],
      [[1n, 2n], [[1n, 2n], [3n, 4n]], [1n, 2n], 777n, 10000n, (1n << 200n) + BigInt(freshBuyerA.address)]
    );
    const dirtyRes = await tradeModule.evaluate({
      token: syntheticToken,
      trader: freshBuyerA.address,
      amount: ethers.parseEther('100'),
      isBuy: true,
      timestamp: now,
      blockNumber: 1n,
      remainingForSale: ethers.parseEther('10000'),
      totalRaised: 0n,
      curveQuote: ethers.parseEther('0.1'),
      proof: dirtyProof,
    });
    expect(dirtyRes.allowed).to.equal(false);
    expect(dirtyRes.revertData.slice(0, 10)).to.equal(
      tradeModule.interface.getError('MalformedProofPayload').selector
    );

    // Overflowing curveQuote near uint256.max must return NullifierQuotaExceeded instead of Panic(0x11)
    const validShapeProof = ethers.AbiCoder.defaultAbiCoder().encode(
      ['uint256[2]', 'uint256[2][2]', 'uint256[2]', 'uint256', 'uint256', 'address'],
      [[1n, 2n], [[1n, 2n], [3n, 4n]], [1n, 2n], 888n, 10000n, freshBuyerA.address]
    );
    const overflowRes = await tradeModule.evaluate({
      token: syntheticToken,
      trader: freshBuyerA.address,
      amount: ethers.parseEther('100'),
      isBuy: true,
      timestamp: now,
      blockNumber: 1n,
      remainingForSale: ethers.parseEther('10000'),
      totalRaised: 0n,
      curveQuote: (1n << 256n) - 1n,
      proof: validShapeProof,
    });
    expect(overflowRes.allowed).to.equal(false);
    expect(overflowRes.revertData.slice(0, 10)).to.equal(
      tradeModule.interface.getError('NullifierQuotaExceeded').selector
    );
  });

  it('reverts with InvalidClubProof (not InvalidClubThreshold) on tampered club proof & locks implementations', async function () {
    await expectCustomRevert(
      customData
        .connect(freshBuyerB)
        .claimAnonymousClubPass([1n, 2n], [[1n, 2n], [3n, 4n]], [1n, 2n], 99999n, 10000, clubEpoch),
      customData,
      'InvalidClubProof'
    );

    // Implementation contracts must reject direct init() calls
    const CustomData = await ethers.getContractFactory('ZKPrivacyCustomData');
    const impl = await CustomData.deploy();
    expect(await impl.initialized()).to.equal(true);
    await expectCustomRevert(
      impl.init(syntheticToken, await harness.getAddress(), '0x', '1.0.0'),
      impl,
      'AlreadyInitialized'
    );
  });
});
