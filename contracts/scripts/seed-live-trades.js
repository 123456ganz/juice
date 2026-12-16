const hre = require('hardhat');
const snarkjs = require('snarkjs');
const fs = require('fs');
const path = require('path');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function makeZkProof(holder, merkleRoot, minThreshold, launchScope, recipientAddr, wasmPath, zkeyPath) {
  const input = {
    identitySecret: holder.identitySecret,
    holdingBalance: holder.holdingBalance.toString(),
    pathElements: holder.pathElements,
    pathIndices: holder.pathIndices,
    merkleRoot: merkleRoot.toString(),
    minThreshold: minThreshold.toString(),
    launchScope: launchScope.toString(),
    recipient: BigInt(recipientAddr).toString(),
  };
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasmPath, zkeyPath);
  const calldataStr = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  const [pA, pB, pC, pubSignals] = JSON.parse('[' + calldataStr + ']');
  return hre.ethers.AbiCoder.defaultAbiCoder().encode(
    ['uint256[2]', 'uint256[2][2]', 'uint256[2]', 'uint256', 'uint256', 'address'],
    [pA, pB, pC, BigInt(pubSignals[0]), BigInt(minThreshold), recipientAddr]
  );
}

async function main() {
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 97n) {
    throw new Error(`BLOCKED: seed-live-trades.js must only run on BSC Testnet (97); got ${network.chainId}.`);
  }
  const deployedPath = path.resolve(__dirname, '../../web/src/lib/deployedContracts.json');
  const deployed = JSON.parse(fs.readFileSync(deployedPath, 'utf8'));
  const snapshot = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../test/fixtures/snapshot.json'), 'utf8')
  );

  const [signer] = await hre.ethers.getSigners();
  const provider = hre.ethers.provider;
  const balBefore = await provider.getBalance(signer.address);
  const latestBlock = await provider.getBlock('latest');
  console.log('Signer:', signer.address);
  console.log('tBNB balance:', hre.ethers.formatEther(balBefore));

  const wasmPath = path.resolve(__dirname, '../../circuits/build/eligibility_js/eligibility.wasm');
  const zkeyPath = path.resolve(__dirname, '../../circuits/build/eligibility_final.zkey');

  const vbnb = await hre.ethers.getContractAt('VeilQuoteToken', deployed.contracts.quoteTokenVBNB);
  const hub = await hre.ethers.getContractAt('VeilFourLaunchHub', deployed.contracts.launchHub);
  const custom = await hre.ethers.getContractAt('ZKPrivacyCustomData', deployed.contracts.flagshipCustomData);
  const meme = await hre.ethers.getContractAt('VeilMemeToken', deployed.contracts.flagshipToken);

  const windowEnd = Number(await custom.privateWindowEnd());
  const isPublic = latestBlock.timestamp >= windowEnd;
  console.log('v4STK phase:', isPublic ? 'PUBLIC' : 'ZK PRIVATE', '| windowEnd:', windowEnd, '| now:', latestBlock.timestamp);

  // Ensure sufficient vBNB allowance
  const allowance = await vbnb.allowance(signer.address, deployed.contracts.launchHub);
  if (allowance < hre.ethers.parseEther('5')) {
    console.log('Approving vBNB...');
    const txA = await vbnb.approve(deployed.contracts.launchHub, hre.ethers.parseEther('50'));
    await txA.wait();
  }

  const executed = [];

  if (!isPublic) {
    // 4 real ZK-verified buys across different Merkle leaves & fee tiers (0.60%, 1.00%, 0.25%, 0.60%)
    const plan = [
      { label: 'T2 Silver ZK Buy (300 v4STK)', holder: snapshot.holders[1], tierFloor: 1000, tokens: '300', maxPay: '0.35' },
      { label: 'T1 Bronze ZK Buy (200 v4STK)', holder: snapshot.holders[2], tierFloor: 100, tokens: '200', maxPay: '0.25' },
      { label: 'T3 Whale ZK Buy (450 v4STK)', holder: snapshot.holders[0], tierFloor: 10000, tokens: '450', maxPay: '0.50' },
      { label: 'T2 Agent ZK Buy (600 v4STK)', holder: snapshot.holders[3], tierFloor: 1000, tokens: '600', maxPay: '0.65' },
    ];

    for (let i = 0; i < plan.length; i++) {
      const step = plan[i];
      console.log(`[${i + 1}/${plan.length}] Generating Groth16 proof & sending ${step.label}...`);
      const proofBytes = await makeZkProof(
        step.holder,
        snapshot.merkleRoot,
        step.tierFloor,
        deployed.flagshipLaunch.launchScope,
        signer.address,
        wasmPath,
        zkeyPath
      );
      const tx = await hub.buy(
        deployed.contracts.flagshipToken,
        hre.ethers.parseEther(step.tokens),
        hre.ethers.parseEther(step.maxPay),
        0,
        proofBytes
      );
      const rcpt = await tx.wait();
      console.log(`  Confirmed block #${rcpt.blockNumber} tx: ${rcpt.hash}`);
      executed.push({ side: 'buy', label: step.label, hash: rcpt.hash, block: rcpt.blockNumber });
      if (i < plan.length - 1) {
        await sleep(17_000);
      }
    }
  } else {
    // Public phase: approve meme token once, then alternate real buys & real sells for green + red candles
    const memeAllowance = await meme.allowance(signer.address, deployed.contracts.launchHub);
    if (memeAllowance < hre.ethers.parseEther('1000')) {
      const txM = await meme.approve(deployed.contracts.launchHub, hre.ethers.parseEther('10000'));
      await txM.wait();
    }
    const plan = [
      { side: 'buy', tokens: '350', maxPay: '0.40' },
      { side: 'sell', tokens: '150', minRecv: '0.10' },
      { side: 'buy', tokens: '500', maxPay: '0.60' },
      { side: 'sell', tokens: '200', minRecv: '0.15' },
      { side: 'buy', tokens: '400', maxPay: '0.45' },
    ];
    for (let i = 0; i < plan.length; i++) {
      const step = plan[i];
      console.log(`[${i + 1}/${plan.length}] Sending public ${step.side} (${step.tokens} v4STK)...`);
      const tx =
        step.side === 'buy'
          ? await hub.buy(deployed.contracts.flagshipToken, hre.ethers.parseEther(step.tokens), hre.ethers.parseEther(step.maxPay), 0, '0x')
          : await hub.sell(deployed.contracts.flagshipToken, hre.ethers.parseEther(step.tokens), hre.ethers.parseEther(step.minRecv), 0, '0x');
      const rcpt = await tx.wait();
      console.log(`  Confirmed block #${rcpt.blockNumber} tx: ${rcpt.hash}`);
      executed.push({ side: step.side, tokens: step.tokens, hash: rcpt.hash, block: rcpt.blockNumber });
      if (i < plan.length - 1) {
        await sleep(17_000);
      }
    }
  }

  const balAfter = await provider.getBalance(signer.address);
  const totalRaised = await hub.totalRaised(deployed.contracts.flagshipToken);
  console.log('Done! Total v4STK raised:', hre.ethers.formatEther(totalRaised), 'vBNB');
  console.log('Remaining tBNB:', hre.ethers.formatEther(balAfter));
  console.log('Executed count:', executed.length);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
