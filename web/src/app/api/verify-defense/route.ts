import { NextRequest, NextResponse } from 'next/server';
import {
  createPublicClient,
  http,
  parseEther,
  encodeAbiParameters,
  decodeErrorResult,
  type Address,
  type Hex,
} from 'viem';
import { bscTestnet } from 'viem/chains';
import deployedData from '@/lib/deployedContracts.json';

export const dynamic = 'force-dynamic';

const RPC_URL = deployedData.rpcUrl443 || 'https://bsc-testnet-rpc.publicnode.com';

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
  if (!revertData || revertData === '0x') return 'No Revert Data';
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
  try {
    const body = (await req.json()) as {
      scenario: 'mempool_theft' | 'sybil_overflow' | 'sell_lock' | 'valid_buy';
      tokenAddress?: Address;
      tradeModule?: Address;
      buyerAddress?: Address;
      encodedProof?: Hex;
    };

    const tokenAddr = (body.tokenAddress || deployedData.contracts.flagshipToken) as Address;
    const tradeModAddr = (body.tradeModule || deployedData.contracts.flagshipTradeModule) as Address;
    const legitBuyer = (body.buyerAddress || deployedData.deployer) as Address;
    const attackerBot = '0x000000000000000000000000000000000000b071' as Address;
    const realOrProbeProof: Hex =
      body.encodedProof && body.encodedProof.length === 706
        ? body.encodedProof
        : buildProbePayload(legitBuyer);

    const client = createPublicClient({
      chain: bscTestnet,
      transport: http(RPC_URL, { timeout: 15_000 }),
    });

    const latestBlock = await client.getBlock();
    const ts = latestBlock.timestamp;
    const bn = latestBlock.number ?? 0n;

    let trader: Address = legitBuyer;
    let isBuy = true;
    let curveQuote = parseEther('0.5');
    let amount = parseEther('500');
    let proof: Hex = realOrProbeProof;

    if (body.scenario === 'mempool_theft') {
      // Attacker copies legitimate buyer's 352-byte proof and submits from attackerBot -> InvalidProofRecipient()
      trader = attackerBot;
      proof = realOrProbeProof;
    } else if (body.scenario === 'sybil_overflow') {
      // Legitimate buyer attempts 10 vBNB exceeding max 3.0 vBNB tier cap -> NullifierQuotaExceeded()
      trader = legitBuyer;
      curveQuote = parseEther('10');
      amount = parseEther('10000');
      proof = realOrProbeProof;
    } else if (body.scenario === 'sell_lock') {
      // Early dump sell attempt during Private Window -> SellLockedDuringPrivateWindow()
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
      scenario: body.scenario,
      chainId: 97,
      blockNumber: Number(bn),
      tradeModule: tradeModAddr,
      nonRevertingCompliant: true,
      allowed: res.allowed,
      feeBps: res.fees?.[0]?.bps ?? 0,
      decodedError,
      rawRevertSelector: res.revertData.slice(0, 10),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Live BSC Testnet evaluate() call failed.',
      },
      { status: 500 }
    );
  }
}
