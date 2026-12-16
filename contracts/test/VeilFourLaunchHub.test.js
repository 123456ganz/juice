const { expect } = require('chai');
const { ethers } = require('hardhat');
const { time } = require('@nomicfoundation/hardhat-network-helpers');
const snarkjs = require('snarkjs');
const fs = require('fs');
const path = require('path');

const WASM_PATH = path.resolve(__dirname, '../../circuits/build/eligibility_js/eligibility.wasm');
const ZKEY_PATH = path.resolve(__dirname, '../../circuits/build/eligibility_final.zkey');
const SNAPSHOT_PATH = path.resolve(__dirname, './fixtures/snapshot.json');

async function buildZKProof({ holder, merkleRoot, minThreshold, launchScope, recipientAddress }) {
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
  const [pA, pB, pC, pubSignals] = JSON.parse('[' + calldataStr + ']');
  const nullifierHash = BigInt(pubSignals[0]);

  const encodedProof = ethers.AbiCoder.defaultAbiCoder().encode(
    ['uint256[2]', 'uint256[2][2]', 'uint256[2]', 'uint256', 'uint256', 'address'],
    [pA, pB, pC, nullifierHash, BigInt(minThreshold), recipientAddress]
  );

  return { encodedProof, nullifierHash };
}

describe('VeilFourLaunchHub + VeilQuoteToken (vBNB) End-to-End', function () {
  this.timeout(60000);

  it('mints vBNB via faucet, creates a live ERC-20 Private Launch, executes ZK buy, and unlocks sell after Private Window', async function () {
    const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
    const [creator, freshBuyer] = await ethers.getSigners();

    const QuoteToken = await ethers.getContractFactory('VeilQuoteToken');
    const vbnb = await QuoteToken.deploy();

    const Verifier = await ethers.getContractFactory('Groth16EligibilityVerifier');
    const verifier = await Verifier.deploy();

    const CustomData = await ethers.getContractFactory('ZKPrivacyCustomData');
    const customDataImpl = await CustomData.deploy();

    const TradeModule = await ethers.getContractFactory('ZKPrivacyTradeModule');
    const tradeModuleImpl = await TradeModule.deploy();

    const Hub = await ethers.getContractFactory('VeilFourLaunchHub');
    const hub = await Hub.deploy(
      await vbnb.getAddress(),
      await verifier.getAddress(),
      await customDataImpl.getAddress(),
      await tradeModuleImpl.getAddress()
    );

    // 1. Fresh buyer claims free 100 vBNB from public faucet
    await (await vbnb.connect(freshBuyer).claimFaucet()).wait();
    expect(await vbnb.balanceOf(freshBuyer.address)).to.equal(ethers.parseEther('100'));

    // 2. Creator launches a custom Private Memecoin on VeilFourLaunchHub
    const launchScope = 999888777666n;
    const txCreate = await hub.connect(creator).createPrivateLaunch(
      'ShadowPepe 4STOCK',
      'sPEPE',
      ethers.parseEther('50000'),
      3600n,
      BigInt(snapshot.merkleRoot),
      launchScope,
      [100n, 1000n, 10000n],
      [ethers.parseEther('0.5'), ethers.parseEther('1.5'), ethers.parseEther('3.0')],
      [100, 60, 25],
      100,
      true
    );
    const receipt = await txCreate.wait();
    const evt = receipt.logs
      .map((l) => {
        try {
          return hub.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e) => e && e.name === 'PrivateLaunchCreated');

    const memeTokenAddr = evt.args.token;
    const memeToken = await ethers.getContractAt('VeilMemeToken', memeTokenAddr);
    expect(await hub.getLaunchesCount()).to.equal(1n);

    // 3. Fresh buyer approves vBNB and buys 1,000 sPEPE (= 1.0 vBNB + 0.25% Whale fee) with real Groth16 proof
    const whale = snapshot.holders[0];
    const { encodedProof } = await buildZKProof({
      holder: whale,
      merkleRoot: snapshot.merkleRoot,
      minThreshold: 10000,
      launchScope,
      recipientAddress: freshBuyer.address,
    });

    await (await vbnb.connect(freshBuyer).approve(await hub.getAddress(), ethers.parseEther('10'))).wait();
    await (
      await hub
        .connect(freshBuyer)
        .buy(memeTokenAddr, ethers.parseEther('1000'), ethers.parseEther('1.1'), 0, encodedProof)
    ).wait();

    expect(await memeToken.balanceOf(freshBuyer.address)).to.equal(ethers.parseEther('1000'));

    // 4. Advance past Private Window and sell 500 sPEPE back for vBNB — verify sell fee is disbursed to creator!
    const creatorBalBeforeSell = await vbnb.balanceOf(creator.address);
    await time.increase(3601);
    await (await memeToken.connect(freshBuyer).approve(await hub.getAddress(), ethers.parseEther('500'))).wait();
    await (await hub.connect(freshBuyer).sell(memeTokenAddr, ethers.parseEther('500'), ethers.parseEther('0.49'), 0, '0x')).wait();
    expect(await memeToken.balanceOf(freshBuyer.address)).to.equal(ethers.parseEther('500'));
    const creatorBalAfterSell = await vbnb.balanceOf(creator.address);
    // 1.00% sell fee on 0.5 vBNB = 0.005 vBNB received by feeRecipient (creator), NOT trapped!
    expect(creatorBalAfterSell - creatorBalBeforeSell).to.equal(ethers.parseEther('0.005'));

    // 5. Rejects native BNB sent accidentally to ERC-20 vBNB buy() & rejects honeypot fees > 10%
    let nativeReverted = false;
    try {
      await hub.connect(freshBuyer).buy(memeTokenAddr, ethers.parseEther('10'), ethers.parseEther('1'), 0, '0x', { value: 1n });
    } catch {
      nativeReverted = true;
    }
    expect(nativeReverted).to.equal(true);

    let honeypotReverted = false;
    try {
      await hub.connect(creator).createPrivateLaunch(
        'Honeypot',
        'HONEY',
        ethers.parseEther('10000'),
        3600n,
        BigInt(snapshot.merkleRoot),
        111222333n,
        [100n, 1000n, 10000n],
        [ethers.parseEther('0.5'), ethers.parseEther('1.5'), ethers.parseEther('3.0')],
        [100, 60, 25],
        10001, // > MAX_FEE_BPS (1000)
        true
      );
    } catch {
      honeypotReverted = true;
    }
    expect(honeypotReverted).to.equal(true);
  });
});
