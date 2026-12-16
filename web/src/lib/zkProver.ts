import { encodeAbiParameters, getAddress, type Hex, isAddress } from 'viem';

export interface SnapshotTier {
  tier: number;
  name: string;
  minThreshold: number;
  capWei: string;
  feeBps: number;
}

export interface SyntheticHolder {
  id: string;
  label: string;
  displayMainWallet: string;
  identitySecret: string;
  holdingBalance: number;
  basketBreakdown: string;
  maxTier: number;
  leaf: string;
  pathElements: string[];
  pathIndices: number[];
}

export interface SnapshotData {
  isSyntheticDemo: boolean;
  note: string;
  levels: number;
  merkleRoot: string;
  tiers: SnapshotTier[];
  holders: SyntheticHolder[];
}

export interface GeneratedZKProof {
  proof: Record<string, unknown>;
  publicSignals: string[];
  nullifierHash: string;
  merkleRoot: string;
  minThreshold: number;
  launchScope: string;
  boundRecipient: `0x${string}`;
  encodedOpenFourProof: Hex;
  proveTimeMs: number;
  verifiedLocally: boolean;
  pA: [string, string];
  pB: [[string, string], [string, string]];
  pC: [string, string];
}

let cachedSnapshot: SnapshotData | null = null;
let cachedVKey: Record<string, unknown> | null = null;

export async function loadSnapshot(): Promise<SnapshotData> {
  if (cachedSnapshot) return cachedSnapshot;
  const res = await fetch('/zk/snapshot.json');
  if (!res.ok) throw new Error('Failed to load /zk/snapshot.json');
  cachedSnapshot = (await res.json()) as SnapshotData;
  return cachedSnapshot;
}

export async function loadVerificationKey(): Promise<Record<string, unknown>> {
  if (cachedVKey) return cachedVKey;
  const res = await fetch('/zk/verification_key.json');
  if (!res.ok) throw new Error('Failed to load /zk/verification_key.json');
  cachedVKey = (await res.json()) as Record<string, unknown>;
  return cachedVKey;
}

export function generateRandomFreshWallet(): `0x${string}` {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `0x${hex}` as `0x${string}`;
}

export async function generateEligibilityProof(params: {
  holder: SyntheticHolder;
  merkleRoot: string;
  minThreshold: number;
  launchScope: string;
  recipientAddress: string;
}): Promise<GeneratedZKProof> {
  if (!isAddress(params.recipientAddress, { strict: false })) {
    throw new Error('Recipient must be a valid 20-byte EVM address.');
  }
  const normalizedRecipient = getAddress(params.recipientAddress.toLowerCase());
  if (params.holder.holdingBalance < params.minThreshold) {
    throw new Error(
      `Holder balance (${params.holder.holdingBalance.toLocaleString()}) is below tier threshold (${params.minThreshold.toLocaleString()}). Circuit constraint GreaterEqThan(64) cannot be satisfied.`
    );
  }

  const snarkjs = await import('snarkjs');
  const vKey = await loadVerificationKey();

  const circuitInput = {
    identitySecret: params.holder.identitySecret,
    holdingBalance: params.holder.holdingBalance.toString(),
    pathElements: params.holder.pathElements,
    pathIndices: params.holder.pathIndices,
    merkleRoot: params.merkleRoot,
    minThreshold: params.minThreshold.toString(),
    launchScope: params.launchScope,
    recipient: BigInt(normalizedRecipient).toString(),
  };

  const t0 = performance.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    circuitInput,
    '/zk/eligibility.wasm',
    '/zk/eligibility_final.zkey'
  );
  const proveTimeMs = Math.round(performance.now() - t0);

  const verifiedLocally = await snarkjs.groth16.verify(vKey, publicSignals, proof);

  const calldataStr: string = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  const parsed = JSON.parse('[' + calldataStr + ']') as [
    [string, string],
    [[string, string], [string, string]],
    [string, string],
    string[],
  ];
  const [pA, pB, pC, pubSignals] = parsed;
  const nullifierHash = BigInt(pubSignals[0]);

  const encodedOpenFourProof = encodeAbiParameters(
    [
      { type: 'uint256[2]' },
      { type: 'uint256[2][2]' },
      { type: 'uint256[2]' },
      { type: 'uint256' },
      { type: 'uint256' },
      { type: 'address' },
    ],
    [
      [BigInt(pA[0]), BigInt(pA[1])],
      [
        [BigInt(pB[0][0]), BigInt(pB[0][1])],
        [BigInt(pB[1][0]), BigInt(pB[1][1])],
      ],
      [BigInt(pC[0]), BigInt(pC[1])],
      nullifierHash,
      BigInt(params.minThreshold),
      normalizedRecipient,
    ]
  );

  return {
    proof: proof as Record<string, unknown>,
    publicSignals,
    nullifierHash: nullifierHash.toString(),
    merkleRoot: params.merkleRoot,
    minThreshold: params.minThreshold,
    launchScope: params.launchScope,
    boundRecipient: normalizedRecipient,
    encodedOpenFourProof,
    proveTimeMs,
    verifiedLocally,
    pA,
    pB,
    pC,
  };
}

export async function verifyExternalProof(
  proof: Record<string, unknown>,
  publicSignals: string[]
): Promise<{ valid: boolean; verifyMs: number }> {
  const snarkjs = await import('snarkjs');
  const vKey = await loadVerificationKey();
  const t0 = performance.now();
  try {
    const valid = await snarkjs.groth16.verify(vKey, publicSignals, proof);
    return { valid, verifyMs: Math.max(1, Math.round(performance.now() - t0)) };
  } catch {
    return { valid: false, verifyMs: Math.max(1, Math.round(performance.now() - t0)) };
  }
}
