import { NextRequest, NextResponse } from 'next/server';
import {
  createPublicClient,
  http,
  formatEther,
  parseAbiItem,
  isAddress,
  zeroAddress,
  type Address,
} from 'viem';
import { bscTestnet } from 'viem/chains';
import deployedData from '@/lib/deployedContracts.json';

export const dynamic = 'force-dynamic';

const RPC_URL =
  process.env.BSC_TESTNET_RPC_URL || deployedData.rpcUrl443 || 'https://bsc-testnet-rpc.publicnode.com';

const HUB_READ_ABI = [
  {
    type: 'function',
    name: 'getAllLaunches',
    inputs: [],
    outputs: [{ type: 'address[]' }],
    stateMutability: 'view',
  },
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
  {
    type: 'function',
    name: 'totalRaised',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'remainingForSale',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
] as const;

const CUSTOM_READ_ABI = [
  { type: 'function', name: 'merkleRoot', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
  { type: 'function', name: 'privateWindowEnd', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
  { type: 'function', name: 'launchScope', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
  { type: 'function', name: 'privateBuyCount', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
  { type: 'function', name: 'totalPrivateQuoteVolume', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
  { type: 'function', name: 'lockSellInPrivate', inputs: [], outputs: [{ type: 'bool' }], stateMutability: 'view' },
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

const ERC20_READ_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
] as const;

const TRADE_EXECUTED_EVENT = parseAbiItem(
  'event TradeExecuted(address indexed token, address indexed trader, bool isBuy, uint256 amount, uint256 curveQuote, uint256 totalFee)'
);

const TRANSFER_EVENT = parseAbiItem(
  'event Transfer(address indexed from, address indexed to, uint256 value)'
);

export async function GET(req: NextRequest) {
  try {
    const hubAddr = deployedData.contracts.launchHub as Address | null;
    const vbnbAddr = deployedData.contracts.quoteTokenVBNB as Address | null;
    if (!hubAddr || !vbnbAddr) {
      return NextResponse.json({ deployed: false, launches: [] });
    }

    const walletParam = req.nextUrl.searchParams.get('wallet');
    const walletAddr =
      walletParam && isAddress(walletParam, { strict: false })
        ? (walletParam as Address)
        : null;

    const client = createPublicClient({
      chain: bscTestnet,
      transport: http(RPC_URL, { timeout: 8_000, batch: true }),
    });

    const [latestBlock, allLaunches, walletVbnbWei, walletTxCount, walletTbnbWei] = await Promise.all([
      client.getBlockNumber(),
      client.readContract({
        address: hubAddr,
        abi: HUB_READ_ABI,
        functionName: 'getAllLaunches',
      }),
      walletAddr
        ? client.readContract({
            address: vbnbAddr,
            abi: ERC20_READ_ABI,
            functionName: 'balanceOf',
            args: [walletAddr],
          })
        : Promise.resolve(0n),
      walletAddr ? client.getTransactionCount({ address: walletAddr }) : Promise.resolve(0),
      walletAddr ? client.getBalance({ address: walletAddr }) : Promise.resolve(0n),
    ]);

    const latestBlockObj = await client.getBlock({ blockNumber: latestBlock });
    const latestTs = Number(latestBlockObj.timestamp);

    // Fetch recent TradeExecuted logs on VeilFourLaunchHub (start within safe free-RPC block span)
    let rawTradeLogs: Awaited<ReturnType<typeof client.getLogs>> = [];
    let winningFromBlock = latestBlock > 4500n ? latestBlock - 4500n : 0n;
    for (const span of [4500n, 2000n]) {
      const fb = latestBlock > span ? latestBlock - span : 0n;
      try {
        rawTradeLogs = await client.getLogs({
          address: hubAddr,
          event: TRADE_EXECUTED_EVENT,
          fromBlock: fb,
          toBlock: latestBlock,
        });
        winningFromBlock = fb;
        break;
      } catch {
        rawTradeLogs = [];
      }
    }
    const fromBlock = winningFromBlock;

    // Fetch exact on-chain timestamps for the NEWEST 30 unique blocks containing real trades
    const uniqueBlockNums = [
      ...new Set(
        rawTradeLogs
          .map((l) => l.blockNumber)
          .filter((b): b is bigint => typeof b === 'bigint')
      ),
    ].slice(-30);

    const blockTsMap = new Map<string, number>();
    await Promise.all(
      uniqueBlockNums.map(async (bn) => {
        try {
          const blk = await client.getBlock({ blockNumber: bn });
          blockTsMap.set(bn.toString(), Number(blk.timestamp));
        } catch {
          // fallback below
        }
      })
    );

    const recentTradeLogs: Array<{
      token: string;
      trader: string;
      isBuy: boolean;
      amount: number;
      curveQuote: number;
      totalFee: number;
      price: number;
      blockNumber: number;
      timestamp: number;
      txHash: string;
    }> = rawTradeLogs.map((l) => {
      const args = (l as unknown as {
        args: {
          token?: Address;
          trader?: Address;
          isBuy?: boolean;
          amount?: bigint;
          curveQuote?: bigint;
          totalFee?: bigint;
        };
      }).args;
      const amt = Number(formatEther(args.amount ?? 0n));
      const quote = Number(formatEther(args.curveQuote ?? 0n));
      const fee = Number(formatEther(args.totalFee ?? 0n));
      const bn = l.blockNumber ?? latestBlock;
      const exactTs =
        blockTsMap.get(bn.toString()) ??
        Math.max(1700000000, Math.round(latestTs - Number(latestBlock - bn) * 0.45));
      return {
        token: String(args.token || '').toLowerCase(),
        trader: String(args.trader || ''),
        isBuy: Boolean(args.isBuy),
        amount: amt,
        curveQuote: quote,
        totalFee: fee,
        price: amt > 0 ? Number((quote / amt).toFixed(6)) : 0.001,
        blockNumber: Number(bn),
        timestamp: exactTs,
        txHash: String(l.transactionHash || ''),
      };
    });

    // Cap to newest 25 launches to protect against permissionless N+1 RPC amplification DoS
    const boundedLaunches = allLaunches.slice(-25);
    const launchSettled = await Promise.allSettled(
      boundedLaunches.map(async (tokenAddr) => {
        const [cfg, totalRaisedWei, remainingWei] = await Promise.all([
          client.readContract({
            address: hubAddr,
            abi: HUB_READ_ABI,
            functionName: 'tokens',
            args: [tokenAddr],
          }),
          client.readContract({
            address: hubAddr,
            abi: HUB_READ_ABI,
            functionName: 'totalRaised',
            args: [tokenAddr],
          }),
          client.readContract({
            address: hubAddr,
            abi: HUB_READ_ABI,
            functionName: 'remainingForSale',
            args: [tokenAddr],
          }),
        ]);

        const customAddr = cfg.customData as Address;
        const [
          merkleRoot,
          privateWindowEnd,
          launchScope,
          privateBuyCount,
          lockSellInPrivate,
          tierCfg,
          vaultBalWei,
          creatorBalWei,
          walletTokenWei,
        ] = await Promise.all([
          client.readContract({ address: customAddr, abi: CUSTOM_READ_ABI, functionName: 'merkleRoot' }),
          client.readContract({ address: customAddr, abi: CUSTOM_READ_ABI, functionName: 'privateWindowEnd' }),
          client.readContract({ address: customAddr, abi: CUSTOM_READ_ABI, functionName: 'launchScope' }),
          client.readContract({ address: customAddr, abi: CUSTOM_READ_ABI, functionName: 'privateBuyCount' }),
          client.readContract({ address: customAddr, abi: CUSTOM_READ_ABI, functionName: 'lockSellInPrivate' }),
          client.readContract({ address: customAddr, abi: CUSTOM_READ_ABI, functionName: 'getTierConfig' }),
          client.readContract({ address: tokenAddr, abi: ERC20_READ_ABI, functionName: 'balanceOf', args: [hubAddr] }),
          client.readContract({ address: tokenAddr, abi: ERC20_READ_ABI, functionName: 'balanceOf', args: [cfg.creator as Address] }),
          walletAddr
            ? client.readContract({ address: tokenAddr, abi: ERC20_READ_ABI, functionName: 'balanceOf', args: [walletAddr] })
            : Promise.resolve(0n),
        ]);

        // Discover real holders from recent Transfer logs + Hub Vault + Creator + Connected Wallet
        const holderCandidateSet = new Set<string>([
          hubAddr.toLowerCase(),
          cfg.creator.toLowerCase(),
        ]);
        if (walletAddr) holderCandidateSet.add(walletAddr.toLowerCase());

        const tokenTrades = recentTradeLogs.filter(
          (t) => t.token === tokenAddr.toLowerCase()
        );
        for (const t of tokenTrades) {
          if (t.trader) holderCandidateSet.add(t.trader.toLowerCase());
        }

        // Also check recent Transfer logs for any additional real on-chain holders
        try {
          const tLogs = await client.getLogs({
            address: tokenAddr,
            event: TRANSFER_EVENT,
            fromBlock,
            toBlock: latestBlock,
          });
          for (const tl of tLogs) {
            const toAddr = tl.args.to ? String(tl.args.to).toLowerCase() : '';
            if (toAddr && toAddr !== zeroAddress) holderCandidateSet.add(toAddr);
          }
        } catch {
          // ignore
        }

        // Read real live balanceOf() for every discovered address
        const holderAddresses = [...holderCandidateSet].slice(0, 20) as Address[];
        const holderBalances = await Promise.all(
          holderAddresses.map(async (addr) => {
            if (addr.toLowerCase() === hubAddr.toLowerCase()) {
              return { address: hubAddr, balance: Number(formatEther(vaultBalWei)), isVault: true };
            }
            if (addr.toLowerCase() === cfg.creator.toLowerCase()) {
              return { address: cfg.creator, balance: Number(formatEther(creatorBalWei)), isVault: false };
            }
            const b = await client.readContract({
              address: tokenAddr,
              abi: ERC20_READ_ABI,
              functionName: 'balanceOf',
              args: [addr],
            });
            return { address: addr, balance: Number(formatEther(b)), isVault: false };
          })
        );

        const totalSupply = Number(formatEther(cfg.saleAmount));
        const holders = holderBalances
          .filter((h) => h.balance > 0)
          .sort((a, b) => (a.isVault ? -1 : b.isVault ? 1 : b.balance - a.balance))
          .map((h, idx) => ({
            rank: idx + 1,
            address: h.address,
            balance: h.balance,
            pct: totalSupply > 0 ? (h.balance / totalSupply) * 100 : 0,
            isVault: h.isVault,
            isConnectedWallet: Boolean(
              walletAddr && h.address.toLowerCase() === walletAddr.toLowerCase()
            ),
          }));

        // Preserve verified on-chain flagship trades if pruned beyond free RPC getLogs window
        const isFlagship =
          deployedData.contracts.flagshipToken &&
          tokenAddr.toLowerCase() === deployedData.contracts.flagshipToken.toLowerCase();
        const verifiedFlagshipTrades = (
          deployedData as {
            verifiedTransactions?: {
              flagshipTrades?: Array<{
                txHash: string;
                trader: string;
                isBuy: boolean;
                amount: number;
                curveQuote: number;
                totalFee: number;
                price: number;
                blockNumber: number;
                timestamp: number;
              }>;
            };
          }
        ).verifiedTransactions?.flagshipTrades;

        const trades = [...tokenTrades];
        if (isFlagship && Array.isArray(verifiedFlagshipTrades)) {
          for (const vt of verifiedFlagshipTrades) {
            if (!trades.some((t) => t.txHash.toLowerCase() === vt.txHash.toLowerCase())) {
              trades.push({
                token: tokenAddr.toLowerCase(),
                ...vt,
              });
            }
          }
        }

        trades.sort((a, b) => a.timestamp - b.timestamp);

        const raisedVbnb = Number(formatEther(totalRaisedWei));
        const targetRaiseVbnb = Number(formatEther(cfg.raiseAmount));
        const remainingTokens = Number(formatEther(remainingWei));
        const latestPrice = trades.length > 0 ? trades[trades.length - 1].price : 0.001;

        return {
          tokenAddress: tokenAddr,
          name: cfg.name,
          symbol: cfg.symbol,
          creator: cfg.creator,
          tradeModule: cfg.tradeModule,
          customData: cfg.customData,
          createBlock: Number(cfg.createBlock),
          totalSupply,
          remainingTokens,
          raisedVbnb,
          targetRaiseVbnb,
          priceVbnb: latestPrice,
          merkleRoot: merkleRoot.toString(),
          launchScope: launchScope.toString(),
          privateWindowEnd: Number(privateWindowEnd),
          isPublicPhase: latestTs >= Number(privateWindowEnd),
          privateBuyCount: Number(privateBuyCount),
          lockSellInPrivate,
          tierThresholds: tierCfg[0].map((v) => Number(v)),
          tierCaps: tierCfg[1].map((v) => Number(formatEther(v))) as [number, number, number],
          tierFeesBps: tierCfg[2].map((v) => Number(v)) as [number, number, number],
          walletTokenBalance: Number(formatEther(walletTokenWei)),
          trades,
          holders,
        };
      })
    );
    const launches = launchSettled
      .filter((r): r is PromiseFulfilledResult<NonNullable<typeof r extends PromiseFulfilledResult<infer T> ? T : never>> => r.status === 'fulfilled')
      .map((r) => r.value);

    return NextResponse.json({
      deployed: true,
      chainId: 97,
      latestBlock: Number(latestBlock),
      latestTimestamp: latestTs,
      hubAddress: hubAddr,
      vbnbAddress: vbnbAddr,
      walletVbnbBalance: Number(formatEther(walletVbnbWei)),
      walletTxCount: Number(walletTxCount),
      walletTbnbBalance: Number(formatEther(walletTbnbWei)),
      launches: launches.reverse(), // newest launches first
    });
  } catch (err) {
    console.error('[bsc-chain] RPC sync error:', err);
    return NextResponse.json(
      {
        deployed: false,
        error: 'Unable to sync BSC Testnet state right now. Please retry.',
        launches: [],
      },
      { status: 500 }
    );
  }
}
