import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as snarkjs from 'snarkjs';
import { buildPoseidon } from 'circomlibjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'build');
const CONTRACTS_DIR = path.resolve(ROOT, '../contracts/contracts/zk');
const WEB_ZK_DIR = path.resolve(ROOT, '../web/public/zk');
const TEST_FIXTURES_DIR = path.resolve(ROOT, '../contracts/test/fixtures');

fs.mkdirSync(BUILD_DIR, { recursive: true });
fs.mkdirSync(CONTRACTS_DIR, { recursive: true });
fs.mkdirSync(WEB_ZK_DIR, { recursive: true });
fs.mkdirSync(TEST_FIXTURES_DIR, { recursive: true });

function runBin(binName, args) {
  const isWin = process.platform === 'win32';
  const binPath = path.join(ROOT, 'node_modules', '.bin', isWin ? `${binName}.cmd` : binName);
  execFileSync(isWin ? 'cmd.exe' : binPath, isWin ? ['/c', binPath, ...args] : args, {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function runCircom() {
  console.log('[1/6] Compiling eligibility.circom with circom2...');
  runBin('circom2', ['eligibility.circom', '--r1cs', '--wasm', '--sym', '-o', 'build']);
}

function runSetup() {
  const ptau0 = 'build/pot12_0000.ptau';
  const ptau1 = 'build/pot12_0001.ptau';
  const ptauFinal = 'build/pot12_final.ptau';
  const r1cs = 'build/eligibility.r1cs';
  const zkey0 = 'build/eligibility_0000.zkey';
  const zkeyFinal = 'build/eligibility_final.zkey';
  const vkeyPath = 'build/verification_key.json';
  const verifierTmp = 'build/Groth16EligibilityVerifier.sol';

  if (!fs.existsSync(path.join(ROOT, ptauFinal))) {
    console.log('[2/6] Running Powers of Tau (2^12 = 4096) via snarkjs CLI...');
    runBin('snarkjs', ['powersoftau', 'new', 'bn128', '12', ptau0]);
    runBin('snarkjs', [
      'powersoftau',
      'contribute',
      ptau0,
      ptau1,
      '--name=VeilFourHackathon',
      '-e=veilfour-openfour-nym-2026-entropy-01',
    ]);
    runBin('snarkjs', ['powersoftau', 'prepare', 'phase2', ptau1, ptauFinal]);
  } else {
    console.log('[2/6] Reusing existing pot12_final.ptau');
  }

  console.log('[3/6] Running Groth16 setup & phase2 contribution...');
  runBin('snarkjs', ['groth16', 'setup', r1cs, ptauFinal, zkey0]);
  runBin('snarkjs', [
    'zkey',
    'contribute',
    zkey0,
    zkeyFinal,
    '--name=VeilFourPhase2',
    '-e=veilfour-phase2-entropy-2026',
  ]);
  runBin('snarkjs', ['zkey', 'export', 'verificationkey', zkeyFinal, vkeyPath]);

  console.log('[4/6] Exporting Groth16EligibilityVerifier.sol...');
  runBin('snarkjs', ['zkey', 'export', 'solidityverifier', zkeyFinal, verifierTmp]);

  let solCode = fs.readFileSync(path.join(ROOT, verifierTmp), 'utf8');
  solCode = solCode
    .replace(/pragma solidity >=0\.7\.0 <0\.9\.0;/g, 'pragma solidity ^0.8.24;')
    .replace(/contract Groth16Verifier/g, 'contract Groth16EligibilityVerifier');

  fs.writeFileSync(path.join(CONTRACTS_DIR, 'Groth16EligibilityVerifier.sol'), solCode);
  fs.copyFileSync(
    path.join(BUILD_DIR, 'eligibility_js', 'eligibility.wasm'),
    path.join(WEB_ZK_DIR, 'eligibility.wasm')
  );
  fs.copyFileSync(path.join(ROOT, zkeyFinal), path.join(WEB_ZK_DIR, 'eligibility_final.zkey'));
  fs.copyFileSync(path.join(ROOT, vkeyPath), path.join(WEB_ZK_DIR, 'verification_key.json'));

  const vKey = JSON.parse(fs.readFileSync(path.join(ROOT, vkeyPath), 'utf8'));
  return { zkeyFinal: path.join(ROOT, zkeyFinal), vKey };
}

async function generateSyntheticSnapshotAndTestProof(zkeyFinal, vKey) {
  console.log('[5/6] Building Poseidon Merkle snapshot (synthetic demo holders)...');
  const poseidon = await buildPoseidon();
  const F = poseidon.F;
  const LEVELS = 5; // Matches VeilFourEligibility(5) in eligibility.circom

  const hash2 = (a, b) => F.toObject(poseidon([BigInt(a), BigInt(b)]));

  const syntheticHolders = [
    {
      id: 'whale-alpha',
      label: '4STOCK Whale Vault (Synthetic Demo)',
      displayMainWallet: '0x71C9...4F2A',
      identitySecret: '849201746291048271649201746291048271649',
      holdingBalance: 84500,
      basketBreakdown: '42,000 4STOCK + 28,500 FOUR + 14,000 BNB-MEME',
      maxTier: 3,
    },
    {
      id: 'silver-builder',
      label: 'Ecosystem Silver Holder (Synthetic Demo)',
      displayMainWallet: '0x3A81...9E11',
      identitySecret: '519048271649201746291048271649201746291',
      holdingBalance: 2750,
      basketBreakdown: '1,950 4STOCK + 800 FOUR',
      maxTier: 2,
    },
    {
      id: 'bronze-community',
      label: 'Community Bronze Member (Synthetic Demo)',
      displayMainWallet: '0x94D0...1C8B',
      identitySecret: '294718293047182930471829304718293047182',
      holdingBalance: 320,
      basketBreakdown: '320 FOUR',
      maxTier: 1,
    },
    {
      id: 'agent-treasury',
      label: 'Autonomous Agent ID #409 (Synthetic Demo)',
      displayMainWallet: '0xE502...7B4D',
      identitySecret: '738291047561928374650192837465019283746',
      holdingBalance: 15200,
      basketBreakdown: '11,000 4STOCK + 4,200 Agent-ID Stake',
      maxTier: 3,
    },
  ];

  const zeros = [0n];
  for (let i = 0; i < LEVELS; i++) {
    zeros.push(hash2(zeros[i], zeros[i]));
  }

  const leaves = syntheticHolders.map((h) => hash2(h.identitySecret, h.holdingBalance));

  let currentLayer = new Map();
  leaves.forEach((leaf, idx) => currentLayer.set(idx, leaf));
  const layers = [currentLayer];

  for (let level = 0; level < LEVELS; level++) {
    const nextLayer = new Map();
    const parentIndices = new Set([...currentLayer.keys()].map((idx) => idx >> 1));
    for (const pIdx of parentIndices) {
      const left = currentLayer.get(pIdx * 2) ?? zeros[level];
      const right = currentLayer.get(pIdx * 2 + 1) ?? zeros[level];
      nextLayer.set(pIdx, hash2(left, right));
    }
    currentLayer = nextLayer;
    layers.push(currentLayer);
  }

  const merkleRoot = (layers[LEVELS].get(0) ?? zeros[LEVELS]).toString();

  const holdersWithProofs = syntheticHolders.map((h, idx) => {
    const pathElements = [];
    const pathIndices = [];
    let curIdx = idx;
    for (let level = 0; level < LEVELS; level++) {
      const isRight = curIdx & 1;
      const siblingIdx = isRight ? curIdx - 1 : curIdx + 1;
      const sibling = layers[level].get(siblingIdx) ?? zeros[level];
      pathElements.push(sibling.toString());
      pathIndices.push(isRight);
      curIdx = curIdx >> 1;
    }
    return {
      ...h,
      leaf: leaves[idx].toString(),
      pathElements,
      pathIndices,
    };
  });

  const snapshot = {
    isSyntheticDemo: true,
    note: 'Synthetic 4STOCK & Four.meme holder snapshot for hackathon verification (no mainnet token purchase required).',
    levels: LEVELS,
    merkleRoot,
    tiers: [
      { tier: 1, name: 'Bronze Community', minThreshold: 100, capWei: '500000000000000000', feeBps: 100 },
      { tier: 2, name: 'Silver Builder', minThreshold: 1000, capWei: '1500000000000000000', feeBps: 60 },
      { tier: 3, name: 'Whale 4STOCK VIP', minThreshold: 10000, capWei: '3000000000000000000', feeBps: 25 },
    ],
    holders: holdersWithProofs,
  };

  fs.writeFileSync(path.join(WEB_ZK_DIR, 'snapshot.json'), JSON.stringify(snapshot, null, 2));
  fs.writeFileSync(path.join(TEST_FIXTURES_DIR, 'snapshot.json'), JSON.stringify(snapshot, null, 2));

  console.log('[6/6] Generating & verifying real sample Groth16 proof...');
  const sampleHolder = holdersWithProofs[0];
  const sampleScope = '12345678901234567890';
  const sampleRecipient = BigInt('0x1111111111111111111111111111111111111111').toString();

  const input = {
    identitySecret: sampleHolder.identitySecret,
    holdingBalance: sampleHolder.holdingBalance.toString(),
    pathElements: sampleHolder.pathElements,
    pathIndices: sampleHolder.pathIndices,
    merkleRoot,
    minThreshold: '10000',
    launchScope: sampleScope,
    recipient: sampleRecipient,
  };

  const t0 = performance.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    input,
    path.join(BUILD_DIR, 'eligibility_js', 'eligibility.wasm'),
    zkeyFinal
  );
  const proveMs = Math.round(performance.now() - t0);
  const ok = await snarkjs.groth16.verify(vKey, publicSignals, proof);
  if (!ok) throw new Error('Groth16 self-verification failed!');

  console.log(`Groth16 proof verified locally in ${proveMs}ms!`);
  console.log(`Merkle Root: ${merkleRoot}`);

  const calldataStr = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  fs.writeFileSync(
    path.join(TEST_FIXTURES_DIR, 'sample-proof.json'),
    JSON.stringify({ proof, publicSignals, calldataStr, proveMs }, null, 2)
  );
}

runCircom();
const { zkeyFinal, vKey } = runSetup();
await generateSyntheticSnapshotAndTestProof(zkeyFinal, vKey);
console.log('ALL ZK CIRCUIT ARTIFACTS BUILT SUCCESSFULLY.');
process.exit(0);
