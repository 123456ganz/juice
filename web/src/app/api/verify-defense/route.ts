import { NextRequest, NextResponse } from 'next/server';
import {
  createPublicClient,
  http,
  parseEther,
  encodeAbiParameters,
  decodeErrorResult,
  isAddress,
  getAddress,
  isHex,
  type Address,
  type Hex,
} from 'viem';
import { bscTestnet } from 'viem/chains';
import deployedData from '@/lib/deployedContracts.json';

export const dynamic = 'force-dynamic';

const RPC_URL =
  process.env.BSC_TESTNET_RPC_URL || deployedData.rpcUrl443 || 'https://bsc-testnet-rpc.publicnode.com';
const ALLOWED_SCENARIOS = new Set(['mempool_theft', 'sybil_overflow', 'sell_lock', 'valid_buy']);

const HUB_LOOKUP_ABI = [
  {
    type: 'function',
    name: 'tokens',
    inputs: [{ name: 'token_', type: 'address' }],
    outputs: [
      {
        type: 'tuple',
        components: [
          { name: 'version', type: 'uint32' },
          { name: 'creator', type: 'address' },
          { name: 'presetId', type: 'uint256' },
          { name: 'token', type: 'address' },
          { name: 'name', type: 'string' },
          { name: 'symbol', type: 'string' },
          { name: 'maxSupply', type: 'uint256' },
          { name: 'saleAmount', type: 'uint256' },
          { name: 'raiseAmount', type: 'uint256' },
          { name: 'quoteAsset', type: 'address' },
          { name: 'vault', type: 'address' },
          { name: 'curveModule', type: 'address' },
          { name: 'tradeModule', type: 'address' },
          { name: 'migrateModule', type: 'address' },
          { name: 'tokenModule', type: 'address' },
          { name: 'customData', type: 'address' },
          { name: 'createBlock', type: 'uint256' },
          { name: 'exists', type: 'bool' },
          { name: 'paused', type: 'bool' },
          { name: 'antiSniperEnabled', type: 'bool' },
        ],
      },
    ],
    stateMutability: 'view',
  },
] as const;

const CUSTOM_CONFIG_ABI = [
  { type: 'function', name: 'privateWindowEnd', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
  {
    type: 'function',
    name: 'getTierConfig',
    inputs: [],
    outputs: [
      { name: 'thresholds', type: 'uint256[3]' },
      { name: 'caps', type: 'uint256[3]' },
      { name: 'feesBps', type: 'uint16[3]' },
    ],
    stateMutability: 'view',
  },
] as const;

const TRADE_MODULE_ABI = [
  {
    type: 'function',
    name: 'evaluate',
    inputs: [
      {
        name: 'ctx',
        type: 'tuple',
        components: [
          { name: 'token', type: 'address' },
          { name: 'trader', type: 'address' },
          { name: 'amount', type: 'uint256' },
          { name: 'isBuy', type: 'bool' },
          { name: 'timestamp', type: 'uint256' },
          { name: 'blockNumber', type: 'uint256' },
          { name: 'remainingForSale', type: 'uint256' },
          { name: 'totalRaised', type: 'uint256' },
          { name: 'curveQuote', type: 'uint256' },
          { name: 'proof', type: 'bytes' },
        ],
      },
    ],
    outputs: [
      {
        name: 'result',
        type: 'tuple',
        components: [
          { name: 'allowed', type: 'bool' },
          { name: 'minAmount', type: 'uint256' },
          { name: 'maxAmount', type: 'uint256' },
          {
            name: 'fees',
            type: 'tuple[]',
            components: [
              { name: 'recipient', type: 'address' },
              { name: 'bps', type: 'uint16' },
            ],
          },
          { name: 'revertData', type: 'bytes' },
        ],
      },
    ],
    stateMutability: 'view',
  },
] as const;

const KNOWN_ERRORS_ABI = [
  { type: 'error', name: 'ProofRequired', inputs: [] },
  { type: 'error', name: 'MalformedProofPayload', inputs: [{ name: 'byteLength', type: 'uint256' }] },
  {
    type: 'error',
    name: 'InvalidProofRecipient',
    inputs: [
      { name: 'boundRecipient', type: 'address' },
      { name: 'actualTrader', type: 'address' },
    ],
  },
  { type: 'error', name: 'InvalidTierThreshold', inputs: [{ name: 'minThreshold', type: 'uint256' }] },
  {
    type: 'error',
    name: 'NullifierQuotaExceeded',
    inputs: [
      { name: 'nullifierHash', type: 'uint256' },
      { name: 'used', type: 'uint256' },
      { name: 'cap', type: 'uint256' },
    ],
  },
  { type: 'error', name: 'InvalidZKProof', inputs: [] },
  {
    type: 'error',
    name: 'SellLockedDuringPrivateWindow',
    inputs: [{ name: 'unlockTimestamp', type: 'uint256' }],
  },
  { type: 'error', name: 'CustomDataNotConfigured', inputs: [] },
] as const;

function decodeCustomRevert(revertData: Hex): string {
  if (!revertData || revertData === '0x') return 'Allowed (Public Phase / Within Cap)';
  try {
    const decoded = decodeErrorResult({ abi: KNOWN_ERRORS_ABI, data: revertData });
    return `${decoded.errorName}()`;
  } catch {
    return `CustomError(${revertData.slice(0, 10)})`;
  }
}

function buildProbePayload(boundRecipient: Address): Hex {
  return encodeAbiParameters(
    [
      { type: 'uint256[2]' },
      { type: 'uint256[2][2]' },
      { type: 'uint256[2]' },
      { type: 'uint256' },
      { type: 'uint256' },
      { type: 'address' },
    ],
    [
      [1n, 2n],
      [
        [1n, 2n],
        [3n, 4n],
      ],
      [1n, 2n],
      9876543210987654321n,
      10000n,
      boundRecipient,
    ]
  );
}

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Malformed JSON body.' }, { status: 400 });
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return NextResponse.json({ ok: false, error: 'Request body must be a JSON object.' }, { status: 400 });
  }

  const body = rawBody as Record<string, unknown>;
  const scenario = typeof body.scenario === 'string' ? body.scenario : '';
  if (!ALLOWED_SCENARIOS.has(scenario)) {
    return NextResponse.json({ ok: false, error: 'Unsupported defense scenario.' }, { status: 400 });
  }

  const rawToken =
    typeof body.tokenAddress === 'string' && body.tokenAddress
      ? body.tokenAddress
      : deployedData.contracts.flagshipToken;
  if (!rawToken || !isAddress(rawToken, { strict: false })) {
    return NextResponse.json({ ok: false, error: 'Invalid tokenAddress.' }, { status: 400 });
  }
  const tokenAddr = getAddress(rawToken.toLowerCase());

  const rawBuyer =
    typeof body.buyerAddress === 'string' && body.buyerAddress
      ? body.buyerAddress
      : deployedData.deployer;
  if (!rawBuyer || !isAddress(rawBuyer, { strict: false })) {
    return NextResponse.json({ ok: false, error: 'Invalid buyerAddress.' }, { status: 400 });
  }
  const legitBuyer = getAddress(rawBuyer.toLowerCase());

  let realOrProbeProof: Hex = buildProbePayload(legitBuyer);
  if (body.encodedProof !== undefined && body.encodedProof !== '0x') {
    if (typeof body.encodedProof !== 'string' || !isHex(body.encodedProof) || body.encodedProof.length !== 706) {
      return NextResponse.json(
        { ok: false, error: 'encodedProof must be a 352-byte hex payload (706 chars).' },
        { status: 400 }
      );
    }
    realOrProbeProof = body.encodedProof;
  }

  try {
    const hubAddr = deployedData.contracts.launchHub as Address;
    const client = createPublicClient({
      chain: bscTestnet,
      transport: http(RPC_URL, { timeout: 8_000, batch: true }),
    });

    // Resolve tradeModule & customData strictly from canonical VeilFourLaunchHub (prevents arbitrary contract DoS!)
    const [cfg, latestBlock] = await Promise.all([
      client.readContract({
        address: hubAddr,
        abi: HUB_LOOKUP_ABI,
        functionName: 'tokens',
        args: [tokenAddr],
      }),
      client.getBlock(),
    ]);

    if (!cfg.exists) {
      return NextResponse.json({ ok: false, error: 'Token is not registered on VeilFourLaunchHub.' }, { status: 404 });
    }

    const tradeModAddr = cfg.tradeModule as Address;
    const customAddr = cfg.customData as Address;
    const [privateWindowEnd, tierCfg] = await Promise.all([
      client.readContract({ address: customAddr, abi: CUSTOM_CONFIG_ABI, functionName: 'privateWindowEnd' }),
      client.readContract({ address: customAddr, abi: CUSTOM_CONFIG_ABI, functionName: 'getTierConfig' }),
    ]);

    const ts = latestBlock.timestamp;
    const bn = latestBlock.number ?? 0n;
    const isPrivateWindowActive = ts < privateWindowEnd;
    const attackerBot = '0x000000000000000000000000000000000000b071' as Address;

    let trader: Address = legitBuyer;
    let isBuy = true;
    let curveQuote = parseEther('0.5');
    let amount = parseEther('500');
    let proof: Hex = realOrProbeProof;

    if (scenario === 'mempool_theft') {
      trader = attackerBot;
      proof = realOrProbeProof;
    } else if (scenario === 'sybil_overflow') {
      trader = legitBuyer;
      // Dynamically exceed launch's highest tier cap so the test works for any custom launch!
      const maxCap = tierCfg[1][2] > 0n ? tierCfg[1][2] : parseEther('3');
      curveQuote = maxCap + parseEther('1');
      amount = curveQuote * 1000n;
      proof = realOrProbeProof;
    } else if (scenario === 'sell_lock') {
      trader = legitBuyer;
      isBuy = false;
      curveQuote = parseEther('0.2');
      amount = parseEther('200');
      proof = '0x';
    }

    const res = await client.readContract({
      address: tradeModAddr,
      abi: TRADE_MODULE_ABI,
      functionName: 'evaluate',
      args: [
        {
          token: tokenAddr,
          trader,
          amount,
          isBuy,
          timestamp: ts,
          blockNumber: bn,
          remainingForSale: parseEther('90000'),
          totalRaised: parseEther('2.05'),
          curveQuote,
          proof,
        },
      ],
    });

    const decodedError = decodeCustomRevert(res.revertData);
    return NextResponse.json({
      ok: true,
      scenario,
      chainId: 97,
      blockNumber: Number(bn),
      tradeModule: tradeModAddr,
      isPrivateWindowActive,
      nonRevertingCompliant: true,
      allowed: res.allowed,
      blocked: !res.allowed,
      feeBps: res.fees?.[0]?.bps ?? 0,
      decodedError,
      rawRevertSelector: res.revertData.slice(0, 10),
    });
  } catch (err) {
    console.error('[verify-defense] RPC error:', err);
    return NextResponse.json(
      { ok: false, error: 'Live BSC Testnet evaluate() probe failed. Please retry.' },
      { status: 500 }
    );
  }
}
