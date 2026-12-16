import { NextRequest, NextResponse } from 'next/server';
import {
  createPublicClient,
  http,
  parseEther,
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
  { type: 'error', name: 'ProofRequiredInPrivateWindow', inputs: [] },
  { type: 'error', name: 'InvalidProofRecipient', inputs: [] },
  { type: 'error', name: 'InvalidZKProof', inputs: [] },
  { type: 'error', name: 'NullifierQuotaExceeded', inputs: [] },
  { type: 'error', name: 'InvalidTierFloor', inputs: [] },
  { type: 'error', name: 'SellLockedDuringPrivateWindow', inputs: [] },
] as const;

function decodeCustomRevert(revertData: Hex): string {
  if (!revertData || revertData === '0x') return 'Allowed (No Error)';
  try {
    const decoded = decodeErrorResult({ abi: KNOWN_ERRORS_ABI, data: revertData });
    return `${decoded.errorName}()`;
  } catch {
    return `CustomError(${revertData.slice(0, 10)})`;
  }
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
    const proofHex = (body.encodedProof || '0x') as Hex;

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
    let proof: Hex = proofHex;

    if (body.scenario === 'mempool_theft') {
      trader = attackerBot;
      // Attacker copies user's real Groth16 proof bytes (or empty if none provided yet)
      proof = proofHex !== '0x' ? proofHex : '0x';
    } else if (body.scenario === 'sybil_overflow') {
      trader = legitBuyer;
      curveQuote = parseEther('10'); // Exceeds max 3.0 vBNB tier cap!
      amount = parseEther('10000');
    } else if (body.scenario === 'sell_lock') {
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
