const hre = require('hardhat');
const snarkjs = require('snarkjs');
const fs = require('fs');
const path = require('path');

async function main() {
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 97n) {
    throw new Error(`BLOCKED: smoke-test-bsc-testnet.js must only run on BSC Testnet (97); got ${network.chainId}.`);
  }
  const deployedPath = path.resolve(__dirname, '../../web/src/lib/deployedContracts.json');
  const deployed = JSON.parse(fs.readFileSync(deployedPath, 'utf8'));
  const snapshot = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../test/fixtures/snapshot.json'), 'utf8')
  );

  const [signer] = await hre.ethers.getSigners();
  console.log('Running LIVE BSC Testnet Groth16 ZK smoke test with:', signer.address);

  const wasmPath = path.resolve(__dirname, '../../circuits/build/eligibility_js/eligibility.wasm');
  const zkeyPath = path.resolve(__dirname, '../../circuits/build/eligibility_final.zkey');

  const whale = snapshot.holders[0]; // Synthetic Whale 84,500 pts -> proves >= 10,000

  // 1. Generate real Groth16 proof bound to signer.address for launch buy
  const buyInput = {
    identitySecret: whale.identitySecret,
    holdingBalance: whale.holdingBalance.toString(),
    pathElements: whale.pathElements,
    pathIndices: whale.pathIndices,
    merkleRoot: snapshot.merkleRoot,
    minThreshold: '10000',
    launchScope: deployed.flagshipLaunch.launchScope,
    recipient: BigInt(signer.address).toString(),
  };

  const { proof, publicSignals } = await snarkjs.groth16.fullProve(buyInput, wasmPath, zkeyPath);
  const calldataStr = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  const [pA, pB, pC, pubSignals] = JSON.parse('[' + calldataStr + ']');
  const nullifierHash = BigInt(pubSignals[0]);

  const encodedProof = hre.ethers.AbiCoder.defaultAbiCoder().encode(
    ['uint256[2]', 'uint256[2][2]', 'uint256[2]', 'uint256', 'uint256', 'address'],
    [pA, pB, pC, nullifierHash, 10000n, signer.address]
  );

  const vbnb = await hre.ethers.getContractAt('VeilQuoteToken', deployed.contracts.quoteTokenVBNB);
  const hub = await hre.ethers.getContractAt('VeilFourLaunchHub', deployed.contracts.launchHub);
  const custom = await hre.ethers.getContractAt(
    'ZKPrivacyCustomData',
    deployed.contracts.flagshipCustomData
  );
  const meme = await hre.ethers.getContractAt('VeilMemeToken', deployed.contracts.flagshipToken);

  console.log('[1/3] Approving vBNB to VeilFourLaunchHub...');
  const txApprove = await vbnb.approve(deployed.contracts.launchHub, hre.ethers.parseEther('10'));
  await txApprove.wait();

  console.log('[2/3] Executing LIVE Groth16 ZK-verified buy (500 v4STK = 0.5 vBNB + 0.25% Whale fee)...');
  const txBuy = await hub.buy(
    deployed.contracts.flagshipToken,
    hre.ethers.parseEther('500'),
    hre.ethers.parseEther('0.6'),
    0,
    encodedProof
  );
  const buyReceipt = await txBuy.wait();
  const memeBal = await meme.balanceOf(signer.address);
  console.log('  LIVE ZK BUY TX:', buyReceipt.hash);
  console.log('  Received v4STK:', hre.ethers.formatEther(memeBal));

  console.log('[3/3] Claiming LIVE Anonymous Holder Club Pass (Epoch 20261215)...');
  const clubEpoch = 20261215n;
  const clubInput = {
    identitySecret: whale.identitySecret,
    holdingBalance: whale.holdingBalance.toString(),
    pathElements: whale.pathElements,
    pathIndices: whale.pathIndices,
    merkleRoot: snapshot.merkleRoot,
    minThreshold: '10000',
    launchScope: clubEpoch.toString(),
    recipient: BigInt(signer.address).toString(),
  };
  const clubRes = await snarkjs.groth16.fullProve(clubInput, wasmPath, zkeyPath);
  const clubCalldata = await snarkjs.groth16.exportSolidityCallData(
    clubRes.proof,
    clubRes.publicSignals
  );
  const [cA, cB, cC, cPub] = JSON.parse('[' + clubCalldata + ']');
  const txClub = await custom.claimAnonymousClubPass(cA, cB, cC, BigInt(cPub[0]), 10000n, clubEpoch);
  const clubReceipt = await txClub.wait();
  console.log('  LIVE CLUB PASS TX:', clubReceipt.hash);

  // Preserve verified flagshipTrades while updating latest smoke-test tx hashes
  deployed.verifiedTransactions = {
    ...(deployed.verifiedTransactions || {}),
    zkBuyTxHash: buyReceipt.hash,
    clubPassTxHash: clubReceipt.hash,
  };
  fs.writeFileSync(deployedPath, JSON.stringify(deployed, null, 2));
  console.log('LIVE BSC TESTNET SMOKE TEST 100% VERIFIED!');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
