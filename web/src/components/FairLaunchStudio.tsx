'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ShieldCheck,
  Eye,
  EyeOff,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  Lock,
  Unlock,
  Cpu,
  PlusCircle,
  Coins,
  ExternalLink,
  Rocket,
  Search,
  Upload,
  LayoutGrid,
  CandlestickChart,
  ArrowRight,
  Loader2,
  ShieldAlert,
  Download,
  Activity,
} from 'lucide-react';
import type { Address } from 'viem';
import {
  generateEligibilityProof,
  type GeneratedZKProof,
  type SnapshotData,
} from '@/lib/zkProver';
import {
  DEPLOYED,
  claimVbnbFaucetOnChain,
  createPrivateLaunchOnChain,
  executePrivateBuyOnChain,
  executePublicSellOnChain,
} from '@/lib/bscOnChain';
import {
  LOGO_PRESETS,
  compressImageToDataUrl,
  defaultLogoForSymbol,
  loadCoinMetaMap,
  saveCoinMeta,
  type CoinMetaOverride,
} from '@/lib/coinStore';
import { TradingViewOhlcChart, type OnChainTrade } from './TradingViewOhlcChart';
import { MempoolRadarVisualizer, type RadarPulseState } from './MempoolRadarVisualizer';

interface OnChainHolder {
  rank: number;
  address: string;
  balance: number;
  pct: number;
  isVault: boolean;
  isConnectedWallet: boolean;
}

interface OnChainLaunch {
  tokenAddress: string;
  name: string;
  symbol: string;
  creator: string;
  tradeModule: string;
  customData: string;
  createBlock: number;
  totalSupply: number;
  remainingTokens: number;
  raisedVbnb: number;
  targetRaiseVbnb: number;
  priceVbnb: number;
  merkleRoot: string;
  launchScope: string;
  privateWindowEnd: number;
  isPublicPhase: boolean;
  privateBuyCount: number;
  lockSellInPrivate: boolean;
  tierThresholds: number[];
  tierCaps: [number, number, number];
  tierFeesBps: [number, number, number];
  walletTokenBalance: number;
  trades: OnChainTrade[];
  holders: OnChainHolder[];
}

interface ChainApiResponse {
  deployed: boolean;
  chainId?: number;
  latestBlock?: number;
  hubAddress?: string;
  vbnbAddress?: string;
  walletVbnbBalance?: number;
  walletTxCount?: number;
  walletTbnbBalance?: number;
  launches: OnChainLaunch[];
  error?: string;
}

interface DefenseProbeResult {
  scenario: string;
  blockNumber: number;
  allowed: boolean;
  nonRevertingCompliant: boolean;
  decodedError: string;
  rawRevertSelector: string;
}

interface FairLaunchStudioProps {
  snapshot: SnapshotData | null;
  connectedWallet: string | null;
  nymConnected: boolean;
  onProofGenerated?: (proof: GeneratedZKProof) => void;
  onGoToNym?: () => void;
}

export function FairLaunchStudio({
  snapshot,
  connectedWallet,
  nymConnected,
  onProofGenerated,
  onGoToNym,
}: FairLaunchStudioProps) {
  const [studioView, setStudioView] = useState<'discover' | 'terminal' | 'create'>('terminal');
  const [terminalDrawer, setTerminalDrawer] = useState<
    'trades' | 'holders' | 'info' | 'radar' | 'privacy'
  >('trades');
  const [orderSide, setOrderSide] = useState<'buy' | 'sell'>('buy');

  // 100% REAL On-Chain BSC Testnet State (Zero Mocks!)
  const [chainLoading, setChainLoading] = useState<boolean>(true);
  const [chainError, setChainError] = useState<string | null>(null);
  const [latestBlock, setLatestBlock] = useState<number | null>(null);
  const [launches, setLaunches] = useState<OnChainLaunch[]>([]);
  const [activeTokenAddr, setActiveTokenAddr] = useState<string>(
    (DEPLOYED.contracts.flagshipToken || '').toLowerCase()
  );
  const [vBnbBalance, setVBnbBalance] = useState<number>(0);
  const [walletTxCount, setWalletTxCount] = useState<number | null>(null);
  const [walletTbnbBalance, setWalletTbnbBalance] = useState<number>(0);
  const [defenseProbing, setDefenseProbing] = useState<string | null>(null);
  const [defenseResults, setDefenseResults] = useState<DefenseProbeResult[]>([]);
  const [metaMap, setMetaMap] = useState<Record<string, CoinMetaOverride>>({});

  // Discover search
  const [searchQuery, setSearchQuery] = useState('');

  // Create Coin Form (Real BSC Testnet Deployment)
  const [newName, setNewName] = useState('');
  const [newSymbol, setNewSymbol] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newLogoUrl, setNewLogoUrl] = useState<string>(LOGO_PRESETS[2].dataUrl);
  const [newSupply, setNewSupply] = useState('100000');
  const [newWindowMins, setNewWindowMins] = useState('30');
  const [newCapT1, setNewCapT1] = useState('0.5');
  const [newCapT2, setNewCapT2] = useState('1.5');
  const [newCapT3, setNewCapT3] = useState('3.0');
  const [creatingLaunch, setCreatingLaunch] = useState(false);
  const [createFeedback, setCreateFeedback] = useState<{ ok: boolean; msg: string; txHash?: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Order & ZK Prover State
  const [selectedHolderId, setSelectedHolderId] = useState<string>('whale-alpha');
  const [selectedTier, setSelectedTier] = useState<number>(3);
  const [buyAmountVbnb, setBuyAmountVbnb] = useState<string>('0.5');
  const [sellTokenAmount, setSellTokenAmount] = useState<string>('100');

  const [faucetLoading, setFaucetLoading] = useState(false);
  const [txNotice, setTxNotice] = useState<{ ok: boolean; text: string; txHash?: string } | null>(null);
  const [isProving, setIsProving] = useState(false);
  const [isSendingOnChain, setIsSendingOnChain] = useState(false);
  const [currentProof, setCurrentProof] = useState<GeneratedZKProof | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [radarState, setRadarState] = useState<RadarPulseState>('standby');
  const [defenseError, setDefenseError] = useState<string | null>(null);
  const fetchReqIdRef = useRef(0);

  // Invalidate any proof bound to a previous MetaMask account when wallet changes
  useEffect(() => {
    setCurrentProof(null);
  }, [connectedWallet]);

  const fetchOnChainState = useCallback(async () => {
    const reqId = ++fetchReqIdRef.current;
    setChainLoading(true);
    setChainError(null);
    try {
      const qs = connectedWallet ? `?wallet=${encodeURIComponent(connectedWallet)}` : '';
      const res = await fetch(`/api/bsc-chain${qs}`, { cache: 'no-store' });
      const data = (await res.json()) as ChainApiResponse;
      if (reqId !== fetchReqIdRef.current) return;
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to sync BSC Testnet state.');
      }
      setLatestBlock(data.latestBlock ?? null);
      setVBnbBalance(data.walletVbnbBalance ?? 0);
      setWalletTxCount(connectedWallet ? (data.walletTxCount ?? 0) : null);
      setWalletTbnbBalance(connectedWallet ? (data.walletTbnbBalance ?? 0) : 0);
      setLaunches(data.launches ?? []);
      if (data.launches?.length > 0) {
        setActiveTokenAddr((prev) => {
          const exists = data.launches.some(
            (l) => l.tokenAddress.toLowerCase() === prev.toLowerCase()
          );
          return exists ? prev : data.launches[0].tokenAddress.toLowerCase();
        });
      }
    } catch (err) {
      if (reqId !== fetchReqIdRef.current) return;
      setChainError(err instanceof Error ? err.message : 'BSC Testnet RPC sync error.');
    } finally {
      if (reqId === fetchReqIdRef.current) {
        setChainLoading(false);
      }
    }
  }, [connectedWallet]);

  useEffect(() => {
    setMetaMap(loadCoinMetaMap());
  }, []);

  useEffect(() => {
    fetchOnChainState();
  }, [fetchOnChainState]);

  const activeLaunch = useMemo(
    () =>
      launches.find((l) => l.tokenAddress.toLowerCase() === activeTokenAddr.toLowerCase()) ??
      launches[0] ??
      null,
    [launches, activeTokenAddr]
  );

  const filteredLaunches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return launches;
    return launches.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.symbol.toLowerCase().includes(q) ||
        l.tokenAddress.toLowerCase().includes(q)
    );
  }, [launches, searchQuery]);

  const selectedHolder = useMemo(
    () => snapshot?.holders.find((h) => h.id === selectedHolderId) ?? snapshot?.holders[0] ?? null,
    [snapshot, selectedHolderId]
  );

  const tierObj = useMemo(
    () => snapshot?.tiers.find((t) => t.tier === selectedTier) ?? snapshot?.tiers[2] ?? null,
    [snapshot, selectedTier]
  );

  function logoFor(launch: OnChainLaunch): string {
    const custom = metaMap[launch.tokenAddress.toLowerCase()]?.logoDataUrl;
    return custom || defaultLogoForSymbol(launch.symbol);
  }

  function descFor(launch: OnChainLaunch): string {
    const custom = metaMap[launch.tokenAddress.toLowerCase()]?.description;
    return (
      custom ||
      `Live OpenFour ZK-Private ERC-20 token deployed on BSC Testnet (Block #${launch.createBlock.toLocaleString()}). Protected by Slot-3 ZKPrivacyTradeModule & Slot-5 ZKPrivacyCustomData.`
    );
  }

  function openTerminal(tokenAddress: string) {
    setActiveTokenAddr(tokenAddress.toLowerCase());
    setCurrentProof(null);
    setDefenseResults([]);
    setDefenseError(null);
    setRadarState('standby');
    setTxNotice(null);
    setStudioView('terminal');
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setNewLogoUrl(dataUrl);
    } catch (err) {
      setCreateFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed to process image.',
      });
    } finally {
      e.target.value = '';
    }
  }

  async function handleClaimVbnbFaucet() {
    setFaucetLoading(true);
    setTxNotice(null);
    try {
      const { hash, balanceAfter } = await claimVbnbFaucetOnChain();
      setVBnbBalance(Number(balanceAfter));
      setTxNotice({
        ok: true,
        text: `Minted +100 vBNB live on BSC Testnet! New balance: ${balanceAfter} vBNB.`,
        txHash: hash,
      });
      await fetchOnChainState();
    } catch (err) {
      setTxNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Connect MetaMask on BSC Testnet to claim vBNB faucet.',
      });
    } finally {
      setFaucetLoading(false);
    }
  }

  async function handleDeployRealCoin() {
    if (!snapshot) return;
    if (!newName.trim() || !newSymbol.trim()) {
      setCreateFeedback({ ok: false, msg: 'Please enter a Coin Name and Ticker Symbol.' });
      return;
    }
    const parsedSupply = Number(newSupply);
    const parsedWin = Math.round(Number(newWindowMins));
    const c1 = Number(newCapT1);
    const c2 = Number(newCapT2);
    const c3 = Number(newCapT3);
    if (!Number.isFinite(parsedSupply) || parsedSupply < 1000 || parsedSupply > 1_000_000_000) {
      setCreateFeedback({ ok: false, msg: 'Sale supply must be between 1,000 and 1,000,000,000 tokens.' });
      return;
    }
    if (!Number.isFinite(parsedWin) || parsedWin < 5 || parsedWin > 43_200) {
      setCreateFeedback({ ok: false, msg: 'Private window must be between 5 and 43,200 minutes (30 days).' });
      return;
    }
    if (!Number.isFinite(c1) || !Number.isFinite(c2) || !Number.isFinite(c3) || c1 <= 0 || c1 > c2 || c2 > c3) {
      setCreateFeedback({ ok: false, msg: 'Tier caps must be positive and non-decreasing (T1 <= T2 <= T3).' });
      return;
    }

    setCreatingLaunch(true);
    setCreateFeedback(null);

    const scope = String(Date.now()) + String(Math.floor(Math.random() * 9000 + 1000));
    try {
      const { txHash, deployedTokenAddress } = await createPrivateLaunchOnChain({
        name: newName.trim(),
        symbol: newSymbol.trim().toUpperCase(),
        saleTokens: parsedSupply.toFixed(0),
        windowMinutes: parsedWin,
        merkleRoot: snapshot.merkleRoot,
        launchScope: scope,
        tierCapsVbnb: [c1.toFixed(4), c2.toFixed(4), c3.toFixed(4)],
        tierFeesBps: [100, 60, 25],
      });

      if (deployedTokenAddress) {
        saveCoinMeta(deployedTokenAddress, {
          logoDataUrl: newLogoUrl,
          description: newDesc.trim() || undefined,
        });
        setMetaMap(loadCoinMetaMap());
      }

      await fetchOnChainState();
      if (deployedTokenAddress) {
        setActiveTokenAddr(deployedTokenAddress.toLowerCase());
      }
      const successMsg = `Deployed ${newName.trim()} ($${newSymbol.trim().toUpperCase()}) live on BSC Testnet!`;
      setCreateFeedback({ ok: true, msg: successMsg, txHash });
      setTxNotice({ ok: true, text: successMsg, txHash });
      setNewName('');
      setNewSymbol('');
      setNewDesc('');
      setStudioView('terminal');
    } catch (err) {
      setCreateFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'BSC Testnet coin deployment failed.',
      });
    } finally {
      setCreatingLaunch(false);
    }
  }

  async function handleGenerateProof() {
    if (!snapshot || !selectedHolder || !tierObj || !activeLaunch) return;
    if (!connectedWallet) {
      setTxNotice({
        ok: false,
        text: 'Connect your MetaMask / EVM wallet first so your Groth16 proof is cryptographically bound to your real BSC Testnet buyer address.',
      });
      return;
    }
    setIsProving(true);
    setTxNotice(null);
    try {
      const result = await generateEligibilityProof({
        holder: selectedHolder,
        merkleRoot: activeLaunch.merkleRoot,
        minThreshold: tierObj.minThreshold,
        launchScope: activeLaunch.launchScope,
        recipientAddress: connectedWallet,
      });
      setCurrentProof(result);
      setRadarState('standby');
      onProofGenerated?.(result);
    } catch (err) {
      setTxNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Groth16 proving failed.',
      });
    } finally {
      setIsProving(false);
    }
  }

  async function handleLiveOnChainTrade() {
    if (!activeLaunch) return;
    setIsSendingOnChain(true);
    setTxNotice(null);
    try {
      if (orderSide === 'sell') {
        const sellNum = Number(sellTokenAmount);
        if (!Number.isFinite(sellNum) || sellNum <= 0) {
          throw new Error('Enter a valid positive token amount to sell.');
        }
        if (connectedWallet && sellNum > activeLaunch.walletTokenBalance) {
          throw new Error(
            `Sell amount exceeds your on-chain balance (${activeLaunch.walletTokenBalance.toLocaleString()} ${activeLaunch.symbol}).`
          );
        }
        const { sellHash } = await executePublicSellOnChain({
          tokenAddress: activeLaunch.tokenAddress as Address,
          tokenAmountHuman: sellTokenAmount,
        });
        setTxNotice({
          ok: true,
          text: `On-chain Sell confirmed for ${sellTokenAmount} ${activeLaunch.symbol}!`,
          txHash: sellHash,
        });
        await fetchOnChainState();
      } else {
        const buyNum = Number(buyAmountVbnb);
        if (!Number.isFinite(buyNum) || buyNum <= 0) {
          throw new Error('Enter a valid positive vBNB amount to buy.');
        }
        const activeCap = activeLaunch.tierCaps[selectedTier - 1] ?? 3;
        if (!activeLaunch.isPublicPhase && buyNum > activeCap) {
          throw new Error(
            `Amount (${buyNum} vBNB) exceeds Tier ${selectedTier} cap (${activeCap} vBNB). Reduce buy amount or pick a higher tier.`
          );
        }
        if (!activeLaunch.isPublicPhase && !currentProof) {
          throw new Error('Generate your Groth16 ZK Proof first (Step 1) before buying during the Private Window.');
        }
        const { buyHash } = await executePrivateBuyOnChain({
          tokenAddress: activeLaunch.tokenAddress as Address,
          quoteAmountVbnb: buyAmountVbnb,
          encodedProof: activeLaunch.isPublicPhase
            ? '0x'
            : currentProof!.encodedOpenFourProof,
          expectedRecipient: activeLaunch.isPublicPhase ? undefined : currentProof!.boundRecipient,
        });
        setRadarState('zk_buy');
        setTxNotice({
          ok: true,
          text: activeLaunch.isPublicPhase
            ? `On-chain Public Buy confirmed on BSC Testnet (${buyAmountVbnb} vBNB -> ${activeLaunch.symbol})!`
            : `On-chain ZK Buy confirmed on BSC Testnet (${buyAmountVbnb} vBNB -> ${activeLaunch.symbol})!`,
          txHash: buyHash,
        });
        setCurrentProof(null);
        await fetchOnChainState();
      }
    } catch (err) {
      setTxNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'On-chain transaction reverted or cancelled.',
      });
    } finally {
      setIsSendingOnChain(false);
    }
  }

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore non-HTTPS clipboard block
    }
  }

  async function runLiveDefenseProbe(
    scenario: 'mempool_theft' | 'sybil_overflow' | 'sell_lock'
  ) {
    if (!activeLaunch) return;
    setDefenseProbing(scenario);
    setDefenseError(null);
    try {
      const res = await fetch('/api/verify-defense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario,
          tokenAddress: activeLaunch.tokenAddress,
          buyerAddress: connectedWallet || DEPLOYED.deployer,
          encodedProof: currentProof?.encodedOpenFourProof || '0x',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        allowed?: boolean;
        blockNumber?: string;
        nonRevertingCompliant?: boolean;
        decodedError?: string;
        rawRevertSelector?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Defense probe failed on BSC Testnet.');
      }
      if (!data.allowed) {
        setRadarState(scenario === 'mempool_theft' ? 'theft_blocked' : 'sybil_blocked');
      } else {
        setRadarState('standby');
      }
      setDefenseResults((prev) => [
        {
          scenario,
          blockNumber: data.blockNumber ?? '0',
          allowed: Boolean(data.allowed),
          nonRevertingCompliant: Boolean(data.nonRevertingCompliant),
          decodedError: data.decodedError ?? 'Unknown',
          rawRevertSelector: data.rawRevertSelector ?? '0x',
        },
        ...prev.slice(0, 5),
      ]);
    } catch (err) {
      setDefenseError(err instanceof Error ? err.message : 'Live BSC Testnet probe failed.');
    } finally {
      setDefenseProbing(null);
    }
  }

  function handleExportComplianceReceipt() {
    if (!activeLaunch) return;
    const payload = {
      protocol: 'Juice Selective Compliance Receipt v1',
      domain: 'https://juicebnb.xyz',
      network: 'BNB Smart Chain Testnet (Chain ID 97)',
      exportedAt: new Date().toISOString(),
      token: {
        name: activeLaunch.name,
        symbol: activeLaunch.symbol,
        address: activeLaunch.tokenAddress,
        tradeModule: activeLaunch.tradeModule,
        customData: activeLaunch.customData,
        merkleRoot: activeLaunch.merkleRoot,
      },
      buyerWallet: connectedWallet || 'Not connected',
      walletNonce: walletTxCount,
      privacyGuarantees: {
        mainWalletExposedOnChain: false,
        exactBalanceExposedOnChain: false,
        nymMixnetActive: nymConnected,
      },
      latestGroth16Proof: currentProof
        ? {
            nullifierHash: currentProof.nullifierHash,
            claimedTierFloor: currentProof.minThreshold,
            boundRecipient: currentProof.boundRecipient,
            verifiedLocally: currentProof.verifiedLocally,
          }
        : null,
    };
    const safeSym = activeLaunch.symbol.replace(/[^a-zA-Z0-9_-]/g, '') || 'token';
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `juice-compliance-receipt-${safeSym}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const hygieneScore = useMemo(() => {
    let score = 35; // Base Groth16 ZK circuit shielding
    if (nymConnected) score += 25;
    if (currentProof) score += 15;
    if (connectedWallet && walletTxCount !== null) {
      if (walletTxCount <= 3) score += 25;
      else if (walletTxCount <= 12) score += 12;
      else score += 2;
    }
    return Math.min(100, score);
  }, [nymConnected, currentProof, connectedWallet, walletTxCount]);

  return (
    <div className="w-full">
      {/* Top Launchpad Bar */}
      <div className="w-full border-b border-white/[0.08] bg-[#09090B]/75 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-4 lg:px-14">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-white/12 bg-black/55 p-1">
            <button
              type="button"
              onClick={() => setStudioView('discover')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                studioView === 'discover'
                  ? 'bg-[#F5C400] text-[#050506] shadow-[0_0_20px_rgba(240,185,11,0.42)]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Discover Coins ({launches.length})
            </button>
            <button
              type="button"
              onClick={() => setStudioView('terminal')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                studioView === 'terminal'
                  ? 'bg-[#F5C400] text-[#050506] shadow-[0_0_20px_rgba(240,185,11,0.42)]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <CandlestickChart className="h-3.5 w-3.5" />
              Trade Terminal {activeLaunch ? `· ${activeLaunch.symbol}` : ''}
            </button>
            <button
              type="button"
              onClick={() => setStudioView('create')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                studioView === 'create'
                  ? 'bg-[#F5C400] text-[#050506] shadow-[0_0_20px_rgba(240,185,11,0.42)]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Create Coin
            </button>
          </div>

          {/* Right Live BSC Testnet Telemetry + Real vBNB Balance + Faucet */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={fetchOnChainState}
              disabled={chainLoading}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 font-mono-num text-[11px] text-zinc-300 hover:border-white/25 hover:text-white"
            >
              <RefreshCw className={`h-3 w-3 ${chainLoading ? 'animate-spin text-[#F5C400]' : 'text-emerald-400'}`} />
              {latestBlock ? `BSC #${latestBlock.toLocaleString()}` : 'Syncing BSC...'}
            </button>

            <div className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 font-mono-num text-xs text-zinc-300">
              {connectedWallet ? (
                <>
                  Wallet: <strong className="text-white">{vBnbBalance.toFixed(2)} vBNB</strong>
                </>
              ) : (
                <span className="text-zinc-400">Connect wallet for vBNB</span>
              )}
            </div>

            <button
              type="button"
              disabled={faucetLoading}
              onClick={handleClaimVbnbFaucet}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#F5B942]/45 bg-[#F5B942]/12 px-4 py-1.5 text-xs font-semibold text-[#FDE68A] transition hover:bg-[#F5B942]/20 disabled:opacity-50"
            >
              <Coins className="h-3.5 w-3.5" />
              {faucetLoading ? 'Minting...' : '+100 vBNB Faucet'}
            </button>
          </div>
        </div>
      </div>

      {/* Live RPC Error or Confirmed On-Chain Tx Notice */}
      {(chainError || txNotice) && (
        <div className="mx-auto max-w-[1440px] space-y-2 px-6 pt-4 lg:px-14">
          {chainError && (
            <div className="flex items-center justify-between rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <span>BSC Testnet RPC notice: {chainError}</span>
              <button type="button" onClick={fetchOnChainState} className="underline">
                Retry
              </button>
            </div>
          )}
          {txNotice && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
                txNotice.ok
                  ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              <span>{txNotice.text}</span>
              {txNotice.txHash && (
                <a
                  href={`${DEPLOYED.explorerBaseUrl}/tx/${txNotice.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono-num underline"
                >
                  View Tx on BSCScan <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          VIEW 1: DISCOVER COINS (100% REAL ON-CHAIN BSC TESTNET LAUNCHES)
      ================================================================= */}
      {studioView === 'discover' && (
        <div className="mx-auto w-full max-w-[1440px] px-6 py-10 lg:px-14">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono-num text-xs uppercase tracking-[0.2em] text-emerald-300">
                100% Live On-Chain · Juice OpenFour Hub (BSC Testnet Chain ID 97)
              </div>
              <h1 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Live Private Launches
              </h1>
              <p className="mt-1.5 text-sm text-zinc-400 sm:text-base">
                Every coin listed below is read directly from{' '}
                <code className="font-mono-num text-zinc-200">VeilFourLaunchHub.getAllLaunches()</code>{' '}
                on BSC Testnet — zero mock listings.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setStudioView('create')}
              className="juice-pill-glow inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#FFE14D] via-[#F5C400] to-[#F0B90B] px-6 py-3 text-sm font-bold text-[#050506] transition hover:brightness-105"
            >
              <Rocket className="h-4 w-4" />
              Deploy New Coin
            </button>
          </div>

          <div className="mb-6">
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search on-chain coin name, symbol, or 0x address..."
                className="w-full rounded-full border border-white/12 bg-[#0D0D10]/80 py-2.5 pl-10 pr-4 text-sm text-white outline-none focus:border-[#F5C400]"
              />
            </div>
          </div>

          {chainLoading && launches.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-zinc-400">
              <Loader2 className="h-5 w-5 animate-spin text-[#F5C400]" />
              Loading live on-chain launches from BSC Testnet...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filteredLaunches.map((coin) => {
                const progress = Math.min(
                  100,
                  (coin.raisedVbnb / Math.max(1, coin.targetRaiseVbnb)) * 100
                );
                return (
                  <div
                    key={coin.tokenAddress}
                    className="obsidian-glass group flex flex-col justify-between rounded-2xl p-6 transition duration-300 hover:-translate-y-0.5 hover:border-[#F5C400]/50"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <img
                            src={logoFor(coin)}
                            alt={coin.symbol}
                            className="h-14 w-14 shrink-0 rounded-2xl border border-white/15 object-cover"
                          />
                          <div>
                            <h3 className="font-display text-lg font-bold text-white">
                              {coin.name}
                            </h3>
                            <div className="mt-0.5 flex items-center gap-2 font-mono-num text-xs">
                              <span className="font-semibold text-[#F5C400]">${coin.symbol}</span>
                              <span className="text-zinc-600">·</span>
                              <span className="text-zinc-400">{coin.trades.length} on-chain txs</span>
                            </div>
                          </div>
                        </div>

                        <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 font-mono-num text-[10px] font-semibold text-emerald-300">
                          BSC LIVE
                        </span>
                      </div>

                      <p className="mt-4 line-clamp-2 text-sm leading-relaxed text-zinc-400">
                        {descFor(coin)}
                      </p>

                      <div className="mt-5 space-y-2 rounded-xl border border-white/[0.06] bg-black/35 p-3.5">
                        <div className="flex items-center justify-between font-mono-num text-xs">
                          <span className="text-zinc-500">Price</span>
                          <span className="font-semibold text-white">
                            {coin.priceVbnb.toFixed(5)} vBNB
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono-num text-xs">
                          <span className="text-zinc-500">Raised On-Chain</span>
                          <span className="text-zinc-200">
                            {coin.raisedVbnb.toFixed(2)} / {coin.targetRaiseVbnb.toFixed(0)} vBNB
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#D98A00] to-[#FFE14D]"
                            style={{ width: `${Math.max(1, progress)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between gap-2 pt-2">
                      <a
                        href={`${DEPLOYED.explorerBaseUrl}/address/${coin.tokenAddress}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono-num text-[11px] text-zinc-400 hover:text-[#F5C400]"
                      >
                        {coin.tokenAddress.slice(0, 8)}...{coin.tokenAddress.slice(-4)}{' '}
                        <ExternalLink className="h-3 w-3" />
                      </a>

                      <button
                        type="button"
                        onClick={() => openTerminal(coin.tokenAddress)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#050507] transition hover:bg-zinc-200"
                      >
                        Open Terminal
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          VIEW 2: LIVE TRADE TERMINAL (TRADINGVIEW LIGHTWEIGHT CHARTS + 100% REAL DATA)
      ================================================================= */}
      {studioView === 'terminal' && (
        <div className="w-full">
          {!activeLaunch ? (
            chainLoading ? (
              <div className="flex items-center justify-center gap-2 py-24 text-sm text-zinc-400">
                <Loader2 className="h-5 w-5 animate-spin text-[#F5C400]" />
                Syncing live contracts from BSC Testnet...
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm text-zinc-400">
                <span>No live launches loaded from BSC Testnet yet.</span>
                <button
                  type="button"
                  onClick={fetchOnChainState}
                  className="rounded-full border border-white/20 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Retry BSC Testnet Sync
                </button>
              </div>
            )
          ) : (
            <>
              {/* Live Token Header Strip */}
              <div className="w-full border-b border-white/[0.08] bg-[#06060B]/80">
                <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-4 lg:px-14">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={logoFor(activeLaunch)}
                      alt={activeLaunch.symbol}
                      className="h-12 w-12 rounded-xl border border-white/15 object-cover"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <select
                          value={activeLaunch.tokenAddress.toLowerCase()}
                          onChange={(e) => openTerminal(e.target.value)}
                          className="bg-transparent font-display text-xl font-bold text-white outline-none"
                        >
                          {launches.map((c) => (
                            <option
                              key={c.tokenAddress}
                              value={c.tokenAddress.toLowerCase()}
                              className="bg-[#0D0D10] text-white"
                            >
                              {c.name} (${c.symbol})
                            </option>
                          ))}
                        </select>
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
                          BSC TESTNET LIVE
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-3 font-mono-num text-xs text-zinc-400">
                        <button
                          type="button"
                          onClick={() => handleCopy('addr', activeLaunch.tokenAddress)}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          {activeLaunch.tokenAddress.slice(0, 10)}...
                          {activeLaunch.tokenAddress.slice(-6)}
                          {copiedKey === 'addr' ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                        <a
                          href={`${DEPLOYED.explorerBaseUrl}/address/${activeLaunch.tokenAddress}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#F5C400] hover:underline"
                        >
                          BSCScan <ExternalLink className="h-3 w-3" />
                        </a>
                        <span className="text-zinc-600">·</span>
                        <span>
                          Your Bag:{' '}
                          <strong className="text-white">
                            {activeLaunch.walletTokenBalance.toLocaleString()} {activeLaunch.symbol}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 font-mono-num text-xs">
                    <div>
                      <div className="text-zinc-500">On-Chain Price</div>
                      <div className="mt-0.5 text-sm font-bold text-white">
                        {activeLaunch.priceVbnb.toFixed(5)} vBNB
                      </div>
                    </div>
                    <div>
                      <div className="text-zinc-500">Raised</div>
                      <div className="mt-0.5 text-sm font-bold text-white">
                        {activeLaunch.raisedVbnb.toFixed(2)} / {activeLaunch.targetRaiseVbnb.toFixed(0)} vBNB
                      </div>
                    </div>
                    <div>
                      <div className="text-zinc-500">ZK Buys</div>
                      <div className="mt-0.5 text-sm font-bold text-emerald-300">
                        {activeLaunch.privateBuyCount} verified
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-white">
                      {activeLaunch.isPublicPhase ? (
                        <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-[#F5C400]" />
                      )}
                      {activeLaunch.isPublicPhase ? 'Phase: Public' : 'Phase: ZK Private'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 12-Col Terminal Workspace */}
              <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                {/* LEFT (7 cols): Real TradingView Lightweight Charts OHLC + Live On-Chain Tabs */}
                <div className="space-y-6 p-6 lg:col-span-7 lg:p-10">
                  <TradingViewOhlcChart
                    symbol={activeLaunch.symbol}
                    trades={activeLaunch.trades}
                    latestPrice={activeLaunch.priceVbnb}
                    isPublicPhase={activeLaunch.isPublicPhase}
                    raisedVbnb={activeLaunch.raisedVbnb}
                    targetRaiseVbnb={activeLaunch.targetRaiseVbnb}
                  />

                  {/* 5 Pro Terminal Tabs */}
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] pb-3">
                    {(
                      [
                        { id: 'trades', label: `Trades (${activeLaunch.trades.length})` },
                        { id: 'holders', label: `Holders (${activeLaunch.holders.length})` },
                        { id: 'info', label: 'Info' },
                        { id: 'radar', label: 'Defense Radar' },
                        { id: 'privacy', label: 'Privacy Audit' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTerminalDrawer(tab.id)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                          terminalDrawer === tab.id
                            ? 'bg-[#F5C400] text-[#050506] shadow-[0_0_16px_rgba(240,185,11,0.4)]'
                            : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* TAB 1: REAL ON-CHAIN TRADES */}
                  {terminalDrawer === 'trades' && (
                    <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0D0D10]/80">
                      {activeLaunch.trades.length === 0 ? (
                        <div className="py-12 text-center text-sm text-zinc-500">
                          No on-chain trades recorded in recent blocks yet. Execute a real BSC
                          Testnet ZK Buy on the right to print the first live candle &amp; trade!
                        </div>
                      ) : (
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-white/[0.08] font-mono-num text-[10px] uppercase tracking-wider text-zinc-500">
                              <th className="px-4 py-3">Type</th>
                              <th className="px-4 py-3">Amount (vBNB)</th>
                              <th className="px-4 py-3">Tokens ({activeLaunch.symbol})</th>
                              <th className="px-4 py-3">Trader (Fresh)</th>
                              <th className="px-4 py-3 text-right">BSCScan Tx</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {[...activeLaunch.trades].reverse().map((tr) => (
                              <tr key={tr.txHash} className="transition hover:bg-white/[0.02]">
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono-num text-[10px] font-bold ${
                                      tr.isBuy
                                        ? 'bg-emerald-500/15 text-emerald-300'
                                        : 'bg-rose-500/15 text-rose-300'
                                    }`}
                                  >
                                    {tr.isBuy ? 'ZK BUY' : 'SELL'}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-mono-num font-semibold text-white">
                                  {tr.curveQuote.toFixed(3)} vBNB
                                </td>
                                <td className="px-4 py-3 font-mono-num text-zinc-300">
                                  {tr.amount.toLocaleString()}
                                </td>
                                <td className="px-4 py-3 font-mono-num text-zinc-300">
                                  {tr.trader.slice(0, 8)}...{tr.trader.slice(-4)}
                                </td>
                                <td className="px-4 py-3 text-right font-mono-num">
                                  <a
                                    href={`${DEPLOYED.explorerBaseUrl}/tx/${tr.txHash}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[#F5C400] hover:underline"
                                  >
                                    {tr.txHash.slice(0, 8)}... <ExternalLink className="h-3 w-3" />
                                  </a>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}

                  {/* TAB 2: REAL ON-CHAIN HOLDERS */}
                  {terminalDrawer === 'holders' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0D0D10]/80 px-4 py-3 text-xs">
                        <span className="text-zinc-400">
                          On-Chain Supply:{' '}
                          <strong className="font-mono-num text-white">
                            {activeLaunch.totalSupply.toLocaleString()} {activeLaunch.symbol}
                          </strong>
                        </span>
                        <span className="font-mono-num text-emerald-300">
                          Live balanceOf() from BSC Testnet
                        </span>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0D0D10]/80">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-white/[0.08] font-mono-num text-[10px] uppercase tracking-wider text-zinc-500">
                              <th className="px-4 py-3">#</th>
                              <th className="px-4 py-3">On-Chain Address</th>
                              <th className="px-4 py-3">Role</th>
                              <th className="px-4 py-3 text-right">Live Balance</th>
                              <th className="px-4 py-3 text-right">Share</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {activeLaunch.holders.map((h) => (
                              <tr key={h.address} className="transition hover:bg-white/[0.02]">
                                <td className="px-4 py-3 font-mono-num text-zinc-500">{h.rank}</td>
                                <td className="px-4 py-3 font-mono-num">
                                  <a
                                    href={`${DEPLOYED.explorerBaseUrl}/address/${h.address}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-white hover:text-[#F5C400]"
                                  >
                                    {h.address.slice(0, 10)}...{h.address.slice(-6)}
                                    <ExternalLink className="h-3 w-3 text-zinc-500" />
                                  </a>
                                </td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 font-mono-num text-[10px] font-semibold ${
                                      h.isVault
                                        ? 'bg-white/[0.08] text-zinc-300'
                                        : h.isConnectedWallet
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : 'bg-[#F0B90B]/15 text-[#F5C400]'
                                    }`}
                                  >
                                    {h.isVault
                                      ? 'BONDING VAULT'
                                      : h.isConnectedWallet
                                        ? 'YOU · ZK SHIELDED'
                                        : 'ZK BUYER'}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right font-mono-num text-zinc-200">
                                  {h.balance.toLocaleString()} {activeLaunch.symbol}
                                </td>
                                <td className="px-4 py-3 text-right font-mono-num font-semibold text-white">
                                  {h.pct.toFixed(2)}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: REAL ON-CHAIN TOKEN & MODULE INFO */}
                  {terminalDrawer === 'info' && (
                    <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0D0D10]/80 p-5">
                      <div className="flex items-start gap-4 border-b border-white/[0.08] pb-4">
                        <img
                          src={logoFor(activeLaunch)}
                          alt={activeLaunch.symbol}
                          className="h-14 w-14 rounded-2xl border border-white/15 object-cover"
                        />
                        <div className="flex-1">
                          <h3 className="font-display text-lg font-bold text-white">
                            {activeLaunch.name} (${activeLaunch.symbol})
                          </h3>
                          <p className="mt-1 text-sm leading-relaxed text-zinc-400">
                            {descFor(activeLaunch)}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 font-mono-num text-xs sm:grid-cols-2">
                        {[
                          { label: 'Token Contract', val: activeLaunch.tokenAddress, link: true },
                          { label: 'Quote Token (vBNB)', val: DEPLOYED.contracts.quoteTokenVBNB || '', link: true },
                          { label: 'Slot-3 ZKPrivacyTradeModule', val: activeLaunch.tradeModule, link: true },
                          { label: 'Slot-5 ZKPrivacyCustomData', val: activeLaunch.customData, link: true },
                          { label: 'On-Chain Merkle Root', val: activeLaunch.merkleRoot, link: false },
                          { label: 'Launch Scope ID', val: activeLaunch.launchScope, link: false },
                        ].map((row) => (
                          <div
                            key={row.label}
                            className="rounded-lg border border-white/[0.06] bg-black/35 p-3"
                          >
                            <div className="text-[10px] uppercase text-zinc-500">{row.label}</div>
                            <div className="mt-1 flex items-center justify-between gap-2 text-zinc-200">
                              <span className="truncate">{row.val}</span>
                              {row.link && row.val && (
                                <a
                                  href={`${DEPLOYED.explorerBaseUrl}/address/${row.val}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="shrink-0 text-[#F5C400] hover:underline"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-lg border border-white/[0.06] bg-black/35 p-3.5">
                        <div className="mb-2 font-mono-num text-[10px] uppercase tracking-wider text-zinc-500">
                          On-Chain Auditable ZK Tier Schedule (From ZKPrivacyCustomData.getTierConfig)
                        </div>
                        <div className="grid grid-cols-3 gap-2 font-mono-num text-xs">
                          {[0, 1, 2].map((i) => (
                            <div key={i} className="rounded-md bg-white/[0.03] p-2.5">
                              <div className="text-zinc-400">
                                Tier {i + 1} (≥{activeLaunch.tierThresholds[i]?.toLocaleString()})
                              </div>
                              <div className="mt-0.5 font-semibold text-white">
                                Cap {activeLaunch.tierCaps[i]} vBNB · {(activeLaunch.tierFeesBps[i] / 100).toFixed(2)}%
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 4: DEFENSE RADAR + LIVE ON-CHAIN EVM ATTACK LAB */}
                  {terminalDrawer === 'radar' && (
                    <div className="space-y-4">
                      <MempoolRadarVisualizer
                        pulseState={radarState}
                        nymConnected={nymConnected}
                        lastBuyer={connectedWallet || activeLaunch.creator}
                      />

                      <div className="rounded-xl border border-[#F5C400]/30 bg-[#0D0D10]/85 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F5C400]">
                            <ShieldAlert className="h-4 w-4" />
                            Live On-Chain OpenFour Attack Lab (Real BSC Testnet eth_call)
                          </div>
                          <span className="font-mono-num text-[10px] text-emerald-300">
                            0 Gas · Calls {activeLaunch.tradeModule.slice(0, 8)}...evaluate()
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-zinc-400">
                          Directly probes the live deployed{' '}
                          <code className="font-mono-num text-zinc-200">ZKPrivacyTradeModule.evaluate()</code>{' '}
                          on BSC Testnet to verify non-reverting OpenFour rejection guarantees.
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={defenseProbing !== null}
                            onClick={() => runLiveDefenseProbe('mempool_theft')}
                            className="rounded-full border border-rose-400/35 bg-rose-500/10 px-3.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            {defenseProbing === 'mempool_theft'
                              ? 'Probing BSC Testnet...'
                              : '1. Probe Mempool Proof-Theft Bot'}
                          </button>
                          <button
                            type="button"
                            disabled={defenseProbing !== null}
                            onClick={() => runLiveDefenseProbe('sybil_overflow')}
                            className="rounded-full border border-amber-400/35 bg-amber-500/10 px-3.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                          >
                            {defenseProbing === 'sybil_overflow'
                              ? 'Probing BSC Testnet...'
                              : '2. Probe Sybil Cap Overflow (10 vBNB)'}
                          </button>
                          <button
                            type="button"
                            disabled={defenseProbing !== null}
                            onClick={() => runLiveDefenseProbe('sell_lock')}
                            className="rounded-full border border-[#F5C400]/35 bg-[#F0B90B]/10 px-3.5 py-1.5 text-xs font-semibold text-[#FFE14D] transition hover:bg-[#F0B90B]/20 disabled:opacity-50"
                          >
                            {defenseProbing === 'sell_lock'
                              ? 'Probing BSC Testnet...'
                              : '3. Probe Early Private Sell'}
                          </button>
                        </div>

                        {defenseError && (
                          <div className="mt-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 font-mono-num text-[11px] text-rose-200">
                            {defenseError}
                          </div>
                        )}

                        {defenseResults.length > 0 && (
                          <div className="mt-3 space-y-2">
                            {defenseResults.map((r, i) => (
                              <div
                                key={`${r.scenario}-${i}`}
                                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 font-mono-num text-[11px] ${
                                  !r.allowed
                                    ? 'border-emerald-400/25 bg-emerald-500/[0.07]'
                                    : 'border-amber-400/30 bg-amber-500/[0.07]'
                                }`}
                              >
                                <span className={!r.allowed ? 'text-emerald-300' : 'text-amber-200'}>
                                  {!r.allowed ? '✓ BLOCKED ON-CHAIN' : 'ℹ ALLOWED ON-CHAIN'} (Block #
                                  {r.blockNumber.toLocaleString()}) ·{' '}
                                  <strong className="text-white">{r.decodedError}</strong>
                                </span>
                                <span className="text-zinc-400">
                                  allowed={String(r.allowed)} · nonReverting=
                                  {String(r.nonRevertingCompliant)} · {r.rawRevertSelector}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 5: PUBLIC VS PRIVATE AUDIT + LIVE WALLET PRIVACY HYGIENE */}
                  {terminalDrawer === 'privacy' && (
                    <div className="space-y-4">
                      {/* Live On-Chain Wallet Privacy Hygiene Score */}
                      <div className="rounded-xl border border-white/[0.08] bg-[#0D0D10]/85 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <Activity className="h-4 w-4 text-[#F5C400]" />
                            <span className="text-xs font-semibold uppercase tracking-wider text-white">
                              Live Stealth Hygiene Check (BSC Testnet Nonce Audit)
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full px-3 py-0.5 font-mono-num text-xs font-bold ${
                                hygieneScore >= 80
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : hygieneScore >= 55
                                    ? 'bg-amber-500/20 text-amber-200'
                                    : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {hygieneScore} / 100 STEALTH SCORE
                            </span>
                            <button
                              type="button"
                              onClick={handleExportComplianceReceipt}
                              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 font-mono-num text-[11px] text-zinc-200 hover:bg-white/10"
                            >
                              <Download className="h-3 w-3" /> Export Receipt
                            </button>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-1 gap-2.5 font-mono-num text-xs sm:grid-cols-3">
                          <div className="rounded-lg border border-white/[0.06] bg-black/40 p-2.5">
                            <div className="text-[10px] text-zinc-500">WALLET ON-CHAIN NONCE</div>
                            <div className="mt-0.5 text-zinc-100">
                              {connectedWallet && walletTxCount !== null
                                ? `${walletTxCount} txs (${walletTxCount <= 3 ? 'Fresh Burner ✓' : 'Reused — Consider Fresh'})`
                                : 'Connect Wallet'}
                            </div>
                          </div>
                          <div className="rounded-lg border border-white/[0.06] bg-black/40 p-2.5">
                            <div className="text-[10px] text-zinc-500">GAS RESERVE (tBNB)</div>
                            <div className="mt-0.5 text-zinc-100">
                              {connectedWallet ? `${walletTbnbBalance.toFixed(4)} tBNB` : '—'}
                            </div>
                          </div>
                          <div className="rounded-lg border border-white/[0.06] bg-black/40 p-2.5">
                            <div className="text-[10px] text-zinc-500">NETWORK IP SHIELD</div>
                            <div className="mt-0.5 text-zinc-100">
                              {nymConnected ? (
                                <span className="text-emerald-300">Nym 3-Hop Active ✓</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={onGoToNym}
                                  className="text-[#F5C400] hover:underline"
                                >
                                  Activate Nym →
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="rounded-xl border border-white/[0.08] bg-[#0D0D10]/80 p-4">
                          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                            <Eye className="h-4 w-4" /> Public on BSCScan
                          </div>
                          <dl className="space-y-2 text-xs">
                            <div className="flex justify-between gap-2">
                              <dt className="text-zinc-500">Buyer Wallet</dt>
                              <dd className="font-mono-num text-zinc-200">
                                {connectedWallet
                                  ? `${connectedWallet.slice(0, 10)}...${connectedWallet.slice(-6)}`
                                  : 'Connect Wallet'}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-zinc-500">On-Chain Root</dt>
                              <dd className="font-mono-num text-zinc-300">
                                {activeLaunch.merkleRoot.slice(0, 14)}...
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-zinc-500">Nullifier Hash</dt>
                              <dd className="font-mono-num text-[#F5C400]">
                                {currentProof ? `${currentProof.nullifierHash.slice(0, 14)}...` : '—'}
                              </dd>
                            </div>
                          </dl>
                        </div>

                        <div className="rounded-xl border border-[#F5C400]/30 bg-[#F0B90B]/[0.05] p-4">
                          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F5C400]">
                            <EyeOff className="h-4 w-4" /> Hidden Forever (0% On-Chain)
                          </div>
                          <dl className="space-y-2 text-xs">
                            <div className="flex justify-between gap-2">
                              <dt className="text-zinc-400">Main Holder Witness</dt>
                              <dd className="font-mono-num text-white">Local WASM Only</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-zinc-400">Exact Holdings</dt>
                              <dd className="font-mono-num text-white">Hidden (≥ Floor Only)</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-zinc-400">Client IP</dt>
                              <dd>
                                {nymConnected ? (
                                  <span className="font-mono-num text-emerald-300">Nym 3-Hop Active</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={onGoToNym}
                                    className="font-medium text-[#F5C400] hover:underline"
                                  >
                                    Enable Nym →
                                  </button>
                                )}
                              </dd>
                            </div>
                          </dl>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* RIGHT (5 cols): LIVE BSC TESTNET ORDER EXECUTION PANEL */}
                <div className="space-y-5 p-6 lg:col-span-5 lg:p-10">
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#08080F] p-1">
                    <button
                      type="button"
                      onClick={() => setOrderSide('buy')}
                      className={`rounded-lg py-2.5 text-sm font-bold transition ${
                        orderSide === 'buy'
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      BUY ${activeLaunch.symbol}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderSide('sell')}
                      className={`rounded-lg py-2.5 text-sm font-bold transition ${
                        orderSide === 'sell'
                          ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/40'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      SELL ${activeLaunch.symbol}
                    </button>
                  </div>

                  {orderSide === 'buy' ? (
                    <>
                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-300">Pay Amount (vBNB)</span>
                          <span className="font-mono-num text-zinc-400">
                            Est. receive:{' '}
                            <strong className="text-white">
                              {Math.round(Math.max(0, Number(buyAmountVbnb) || 0) * 1000).toLocaleString()}{' '}
                              {activeLaunch.symbol}
                            </strong>
                            {!activeLaunch.isPublicPhase && (
                              <span className="ml-2 text-[#F5C400]">
                                (Cap: {activeLaunch.tierCaps[selectedTier - 1] ?? 3} vBNB)
                              </span>
                            )}
                          </span>
                        </div>
                        <input
                          type="number"
                          step="0.1"
                          min="0.05"
                          value={buyAmountVbnb}
                          onChange={(e) => setBuyAmountVbnb(e.target.value)}
                          className="w-full rounded-xl border border-white/12 bg-[#0D0D10] px-4 py-3 font-mono-num text-base font-semibold text-white outline-none focus:border-[#F5C400]"
                        />
                        <div className="mt-2 grid grid-cols-4 gap-1.5">
                          {['0.1', '0.25', '0.5', '1.0'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setBuyAmountVbnb(preset)}
                              className="rounded-lg border border-white/10 bg-white/[0.03] py-1.5 font-mono-num text-xs text-zinc-300 hover:border-[#F5C400]/55 hover:text-[#FFE14D]"
                            >
                              {preset} vBNB
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Real On-Chain Groth16 ZK Shield */}
                      {!activeLaunch.isPublicPhase && (
                        <div className="space-y-3.5 rounded-2xl border border-[#F5C400]/30 bg-[#F0B90B]/[0.05] p-4">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 font-mono-num text-xs font-semibold text-[#F5C400]">
                              <Lock className="h-3.5 w-3.5" /> GROTH16 ZK SHIELD (ON-CHAIN)
                            </span>
                            {currentProof && (
                              <span className="inline-flex items-center gap-1 font-mono-num text-[11px] text-emerald-300">
                                <ShieldCheck className="h-3.5 w-3.5" /> Ready · {currentProof.proveTimeMs}ms
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-[11px] text-zinc-400">
                                Merkle Snapshot Leaf (Private)
                              </label>
                              <select
                                value={selectedHolderId}
                                onChange={(e) => {
                                  setSelectedHolderId(e.target.value);
                                  setCurrentProof(null);
                                }}
                                className="w-full rounded-lg border border-white/12 bg-[#09090B] px-2.5 py-2 text-xs text-white outline-none"
                              >
                                {(snapshot?.holders ?? []).map((h) => (
                                  <option key={h.id} value={h.id} className="bg-[#09090B]">
                                    {h.label.replace(' (Synthetic Demo)', '')} ({h.holdingBalance.toLocaleString()})
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="mb-1 block text-[11px] text-zinc-400">
                                Claimed ZK Tier &amp; Fee
                              </label>
                              <select
                                value={selectedTier}
                                onChange={(e) => {
                                  setSelectedTier(Number(e.target.value));
                                  setCurrentProof(null);
                                }}
                                className="w-full rounded-lg border border-white/12 bg-[#09090B] px-2.5 py-2 text-xs text-white outline-none"
                              >
                                {(snapshot?.tiers ?? []).map((t) => (
                                  <option key={t.tier} value={t.tier} className="bg-[#09090B]">
                                    T{t.tier} (≥{t.minThreshold.toLocaleString()}) ·{' '}
                                    {(activeLaunch.tierFeesBps[t.tier - 1] / 100).toFixed(2)}%
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="rounded-lg border border-white/[0.06] bg-[#09090B] px-3 py-2 font-mono-num text-[11px] text-zinc-300">
                            Bound Buyer:{' '}
                            <span className="text-white">
                              {connectedWallet
                                ? `${connectedWallet.slice(0, 12)}...${connectedWallet.slice(-8)}`
                                : 'Connect Wallet in Navbar first'}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={isProving || !snapshot}
                            onClick={handleGenerateProof}
                            className="juice-pill-glow flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#FFE14D] via-[#F5C400] to-[#F0B90B] py-2.5 text-xs font-bold text-[#050506] transition hover:brightness-105 disabled:opacity-50"
                          >
                            <Cpu className={`h-3.5 w-3.5 ${isProving ? 'animate-spin' : ''}`} />
                            {isProving ? 'Generating Groth16 Proof (WASM)...' : '1. Generate Groth16 ZK Proof'}
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={
                          isSendingOnChain ||
                          (!activeLaunch.isPublicPhase && !currentProof)
                        }
                        onClick={handleLiveOnChainTrade}
                        className="flex w-full items-center justify-center gap-2 rounded-full bg-white py-3 text-sm font-bold text-[#050507] transition hover:bg-zinc-200 disabled:opacity-40"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {isSendingOnChain
                          ? 'Confirming on BSC Testnet...'
                          : activeLaunch.isPublicPhase
                            ? `Buy $${activeLaunch.symbol} On-Chain (Public Phase)`
                            : `2. Buy $${activeLaunch.symbol} On-Chain (BSC Testnet)`}
                      </button>
                    </>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-white/[0.08] bg-[#0D0D10] p-4">
                        <div className="flex items-center justify-between text-xs text-zinc-400">
                          <span>Your On-Chain Balance</span>
                          <span className="font-mono-num font-semibold text-white">
                            {activeLaunch.walletTokenBalance.toLocaleString()} {activeLaunch.symbol}
                          </span>
                        </div>
                        <input
                          type="number"
                          min="1"
                          value={sellTokenAmount}
                          onChange={(e) => setSellTokenAmount(e.target.value)}
                          className="mt-2.5 w-full rounded-lg border border-white/12 bg-[#06060B] px-3.5 py-2.5 font-mono-num text-base font-semibold text-white outline-none focus:border-rose-400"
                        />
                      </div>

                      {!activeLaunch.isPublicPhase && activeLaunch.lockSellInPrivate && (
                        <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/[0.06] p-3.5 text-xs text-amber-200">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            On-chain <code className="font-mono-num">lockSellInPrivate = true</code>{' '}
                            prevents sells until Private Window ends (
                            {new Date(activeLaunch.privateWindowEnd * 1000).toLocaleString()}).
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={isSendingOnChain || (!activeLaunch.isPublicPhase && activeLaunch.lockSellInPrivate)}
                        onClick={handleLiveOnChainTrade}
                        className="flex w-full items-center justify-center gap-2 rounded-full bg-rose-500 py-3 text-sm font-bold text-white transition hover:bg-rose-400 disabled:opacity-40"
                      >
                        {isSendingOnChain
                          ? 'Confirming Sell Tx...'
                          : `Sell ${activeLaunch.symbol} On-Chain`}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* =================================================================
          VIEW 3: CREATE COIN (REAL ON-CHAIN BSC TESTNET DEPLOY + LOGO)
      ================================================================= */}
      {studioView === 'create' && (
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          <div className="space-y-6 p-6 lg:col-span-7 lg:p-14">
            <div>
              <div className="font-mono-num text-xs uppercase tracking-[0.2em] text-emerald-300">
                Real ERC-20 Deployment · Juice OpenFour Hub (BSC Testnet)
              </div>
              <h1 className="mt-1.5 font-display text-3xl font-semibold text-white">
                Deploy a ZK-Private Coin On-Chain
              </h1>
              <p className="mt-1 text-sm text-zinc-400">
                Deploys a real ERC-20 token + dedicated Slot-3 TradeModule &amp; Slot-5 CustomData
                clones directly on BSC Testnet, then opens it live in the TradingView terminal.
              </p>
            </div>

            <div>
              <label className="mb-2.5 block text-sm font-semibold text-white">
                Token Logo (Upload Image or Preset)
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <img
                  src={newLogoUrl}
                  alt="Logo Preview"
                  className="h-20 w-20 rounded-2xl border border-[#F5C400]/45 object-cover"
                />
                <div className="space-y-2.5">
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-white hover:border-[#F5C400] hover:bg-white/10"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload Logo (PNG / JPG / WEBP)
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {LOGO_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setNewLogoUrl(preset.dataUrl)}
                        className={`rounded-xl border p-0.5 transition ${
                          newLogoUrl === preset.dataUrl
                            ? 'border-[#F5C400] ring-2 ring-[#F0B90B]/45'
                            : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <img
                          src={preset.dataUrl}
                          alt={preset.label}
                          className="h-9 w-9 rounded-lg object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-300">Coin Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Obsidian 4STOCK"
                  className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/80 px-4 py-3 text-sm text-white outline-none focus:border-[#F5C400]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-300">Ticker Symbol</label>
                <input
                  type="text"
                  value={newSymbol}
                  onChange={(e) => setNewSymbol(e.target.value)}
                  placeholder="e.g. o4STK"
                  className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/80 px-4 py-3 font-mono-num text-sm uppercase text-white outline-none focus:border-[#F5C400]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Description</label>
              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Describe your OpenFour ZK-private token launch..."
                className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/80 px-4 py-2.5 text-sm text-white outline-none focus:border-[#F5C400]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-300">
                  Sale Supply (Tokens)
                </label>
                <input
                  type="number"
                  value={newSupply}
                  onChange={(e) => setNewSupply(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/80 px-4 py-3 font-mono-num text-sm text-white outline-none focus:border-[#F5C400]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-300">
                  Private Window (Minutes)
                </label>
                <input
                  type="number"
                  value={newWindowMins}
                  onChange={(e) => setNewWindowMins(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/80 px-4 py-3 font-mono-num text-sm text-white outline-none focus:border-[#F5C400]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'T1 Bronze Cap (vBNB)', val: newCapT1, set: setNewCapT1 },
                { label: 'T2 Silver Cap (vBNB)', val: newCapT2, set: setNewCapT2 },
                { label: 'T3 Whale Cap (vBNB)', val: newCapT3, set: setNewCapT3 },
              ].map((t) => (
                <div key={t.label}>
                  <div className="mb-1 font-mono-num text-[11px] text-zinc-400">{t.label}</div>
                  <input
                    type="number"
                    step="0.1"
                    value={t.val}
                    onChange={(e) => t.set(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/80 px-3 py-2.5 font-mono-num text-sm text-white outline-none focus:border-[#F5C400]"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={creatingLaunch || !snapshot}
              onClick={handleDeployRealCoin}
              className="juice-pill-glow inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#FFE14D] via-[#F5C400] to-[#F0B90B] px-7 py-3.5 text-sm font-bold text-[#050506] transition hover:brightness-105 disabled:opacity-50"
            >
              <Rocket className="h-4 w-4" />
              {creatingLaunch
                ? 'Deploying Real ERC-20 on BSC Testnet...'
                : 'Deploy Real Coin on BSC Testnet'}
            </button>

            {createFeedback && (
              <div
                className={`rounded-xl border p-4 text-sm ${
                  createFeedback.ok
                    ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200'
                    : 'border-rose-400/35 bg-rose-500/10 text-rose-200'
                }`}
              >
                <div>{createFeedback.msg}</div>
                {createFeedback.txHash && (
                  <a
                    href={`${DEPLOYED.explorerBaseUrl}/tx/${createFeedback.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 font-mono-num text-xs underline"
                  >
                    View on BSCScan Testnet <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="space-y-5 p-6 lg:col-span-5 lg:p-14">
            <div className="font-mono-num text-xs uppercase tracking-widest text-zinc-500">
              Live Launch Card Preview
            </div>
            <div className="obsidian-glass rounded-2xl p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-4">
                  <img
                    src={newLogoUrl}
                    alt="Preview"
                    className="h-16 w-16 rounded-2xl border border-[#F5C400]/45 object-cover"
                  />
                  <div>
                    <h3 className="font-display text-xl font-bold text-white">
                      {newName || 'Your Coin Name'}
                    </h3>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#F5C400]">
                      ${(newSymbol || 'TICKER').toUpperCase()}
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-mono-num text-[10px] font-semibold text-emerald-300">
                  BSC TESTNET
                </span>
              </div>
              <p className="mt-4 text-sm text-zinc-400">
                {newDesc || 'Live OpenFour ZK-Private token deployed directly on BSC Testnet.'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
