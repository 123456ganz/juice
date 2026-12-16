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

fs.mkdirSync(CONTRACTS_DIR, { recursive: true });
fs.mkdirSync(WEB_ZK_DIR, { recursive: true });
fs.mkdirSync(TEST_FIXTURES_DIR, { recursive: true });

// 1. Patch & copy Groth16EligibilityVerifier.sol
let solCode = fs.readFileSync(path.join(BUILD_DIR, 'Groth16EligibilityVerifier.sol'), 'utf8');
solCode = solCode
  .replace(/pragma solidity >=0\.7\.0 <0\.9\.0;/g, 'pragma solidity ^0.8.24;')
  .replace(/contract Groth16Verifier/g, 'contract Groth16EligibilityVerifier');
fs.writeFileSync(path.join(CONTRACTS_DIR, 'Groth16EligibilityVerifier.sol'), solCode);

// 2. Copy browser WASM + zkey + vkey to web/public/zk
fs.copyFileSync(
  path.join(BUILD_DIR, 'eligibility_js', 'eligibility.wasm'),
  path.join(WEB_ZK_DIR, 'eligibility.wasm')
);
fs.copyFileSync(
  path.join(BUILD_DIR, 'eligibility_final.zkey'),
  path.join(WEB_ZK_DIR, 'eligibility_final.zkey')
);
fs.copyFileSync(
  path.join(BUILD_DIR, 'verification_key.json'),
  path.join(WEB_ZK_DIR, 'verification_key.json')
);

// 3. Build Poseidon Merkle snapshot (synthetic demo holders)
const poseidon = await buildPoseidon();
const F = poseidon.F;
const LEVELS = 5;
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
  return { ...h, leaf: leaves[idx].toString(), pathElements, pathIndices };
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

// 4. Self-test a real Groth16 proof
const vKey = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'verification_key.json'), 'utf8'));
const sampleHolder = holdersWithProofs[0];
const input = {
  identitySecret: sampleHolder.identitySecret,
  holdingBalance: sampleHolder.holdingBalance.toString(),
  pathElements: sampleHolder.pathElements,
  pathIndices: sampleHolder.pathIndices,
  merkleRoot,
  minThreshold: '10000',
  launchScope: '12345678901234567890',
  recipient: BigInt('0x1111111111111111111111111111111111111111').toString(),
};

const t0 = performance.now();
const { proof, publicSignals } = await snarkjs.groth16.fullProve(
  input,
  path.join(BUILD_DIR, 'eligibility_js', 'eligibility.wasm'),
  path.join(BUILD_DIR, 'eligibility_final.zkey')
);
const proveMs = Math.round(performance.now() - t0);
const ok = await snarkjs.groth16.verify(vKey, publicSignals, proof);
if (!ok) throw new Error('Groth16 self-verification failed!');

console.log(`EXPORTED ALL ARTIFACTS. Verified real Groth16 proof in ${proveMs}ms!`);
console.log(`Merkle Root: ${merkleRoot}`);
process.exit(0);
