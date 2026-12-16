'use client';

import { useEffect, useState } from 'react';
import {
  Radio,
  ShieldAlert,
  GlobeLock,
  Activity,
  Copy,
  Check,
  Download,
  CheckCircle2,
  XCircle,
  Loader2,
  Shield,
} from 'lucide-react';
import {
  BSC_TESTNET_RPC_443,
  buildMarkdownRoutingReport,
  ensureMixTunnel,
  installLeakGuard,
  runAntiBypassLeakTest,
  runBscThreeFlowBenchmark,
  runIpEchoComparison,
  subscribeLeakEvents,
  type FlowLatencyRow,
  type IpEchoResult,
  type LeakGuardEvent,
  type TunnelStatus,
} from '@/lib/nymMixnet';

interface NymRoutingPanelProps {
  tunnelStatus: TunnelStatus;
  setupMs: number | null;
  onTunnelStateChange: (status: TunnelStatus, setupMs: number | null) => void;
}

export function NymRoutingPanel({
  tunnelStatus,
  setupMs,
  onTunnelStateChange,
}: NymRoutingPanelProps) {
  const [tunnelError, setTunnelError] = useState<string | null>(null);
  const [ipEcho, setIpEcho] = useState<IpEchoResult | null>(null);
  const [runningEcho, setRunningEcho] = useState(false);

  const [antiBypassRes, setAntiBypassRes] = useState<{ blocked: boolean; message: string } | null>(
    null
  );
  const [leakEvents, setLeakEvents] = useState<LeakGuardEvent[]>([]);

  const [flows, setFlows] = useState<FlowLatencyRow[]>([]);
  const [runningFlows, setRunningFlows] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);

  useEffect(() => {
    installLeakGuard();
    return subscribeLeakEvents(setLeakEvents);
  }, []);

  async function handleConnectTunnel() {
    setTunnelError(null);
    onTunnelStateChange('connecting', null);
    try {
      const ms = await ensureMixTunnel();
      onTunnelStateChange('connected', ms);
    } catch (err) {
      onTunnelStateChange('error', null);
      setTunnelError(err instanceof Error ? err.message : 'Nym mix-tunnel failed to initialize.');
    }
  }

  async function handleRunIpEcho() {
    setRunningEcho(true);
    try {
      if (tunnelStatus !== 'connected') {
        const ms = await ensureMixTunnel();
        onTunnelStateChange('connected', ms);
      }
      const res = await runIpEchoComparison();
      setIpEcho(res);
    } catch (err) {
      setIpEcho({
        serviceUrl: 'https://api.ipify.org',
        directIp: null,
        mixnetIp: null,
        directMs: null,
        mixnetMs: null,
        verifiedDifferent: false,
        error: err instanceof Error ? err.message : 'Echo test failed.',
      });
    } finally {
      setRunningEcho(false);
    }
  }

  async function handleAntiBypass() {
    const res = await runAntiBypassLeakTest();
    setAntiBypassRes(res);
  }

  async function handleRunBenchmark() {
    setRunningFlows(true);
    try {
      if (tunnelStatus !== 'connected') {
        const ms = await ensureMixTunnel();
        onTunnelStateChange('connected', ms);
      }
      const rows = await runBscThreeFlowBenchmark();
      setFlows(rows);
    } catch (err) {
      setTunnelError(err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setRunningFlows(false);
    }
  }

  async function handleCopyReport() {
    const md = buildMarkdownRoutingReport({
      setupMs,
      ipEcho,
      flows,
      antiBypassMsg: antiBypassRes?.message ?? null,
    });
    try {
      await navigator.clipboard?.writeText(md);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1800);
    } catch {
      // ignore non-HTTPS clipboard block
    }
  }

  function handleDownloadReport() {
    const md = buildMarkdownRoutingReport({
      setupMs,
      ipEcho,
      flows,
      antiBypassMsg: antiBypassRes?.message ?? null,
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'veilfour-nym-routing-report.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="w-full">
      {/* Full-Width Header Band */}
      <div className="w-full border-b border-white/[0.08] bg-[#07070D]/60 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-end justify-between gap-6 px-6 py-10 lg:px-14">
          <div>
            <div className="font-mono-num text-xs uppercase tracking-[0.2em] text-violet-300">
              @nymproject/mix-fetch@3.1.2 · Zero VPS · Port 443 Compliant
            </div>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Nym Mixnet Privacy &amp; Routing Report
            </h1>
            <p className="mt-2 max-w-2xl text-base text-zinc-400">
              Routes BSC Testnet JSON-RPC across 3 Nym Sphinx mix layers straight from your browser,
              with live verification for all 4 required Nym Routing Report proofs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={tunnelStatus === 'connecting' || tunnelStatus === 'connected'}
              onClick={handleConnectTunnel}
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#050507] transition hover:bg-zinc-200 disabled:opacity-70"
            >
              {tunnelStatus === 'connecting' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GlobeLock className="h-4 w-4" />
              )}
              {tunnelStatus === 'connected'
                ? `Mixnet Connected${setupMs !== null ? ` (${setupMs}ms)` : ''}`
                : tunnelStatus === 'connecting'
                  ? 'Bootstrapping smolmix-wasm...'
                  : 'Connect Nym Mixnet'}
            </button>

            <button
              type="button"
              onClick={handleCopyReport}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-white/10"
            >
              {copiedReport ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copiedReport ? 'Copied' : 'Copy .md'}
            </button>

            <button
              type="button"
              onClick={handleDownloadReport}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-white/10"
            >
              <Download className="h-4 w-4" /> Export
            </button>
          </div>
        </div>
      </div>

      {tunnelError && (
        <div className="mx-auto max-w-[1440px] px-6 pt-6 lg:px-14">
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 font-mono-num text-sm text-rose-200">
            {tunnelError}
          </div>
        </div>
      )}

      {/* Full-Width Part 2 & Part 3 Split */}
      <div className="w-full border-b border-white/[0.08]">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {/* Part 2 */}
          <div className="p-6 lg:p-14">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-mono-num text-xs uppercase tracking-widest text-zinc-500">
                  Part 2 · Positive Proof
                </div>
                <h2 className="mt-1 font-display text-xl font-semibold text-white">
                  Source IP Echo Comparison
                </h2>
              </div>
              <button
                type="button"
                disabled={runningEcho}
                onClick={handleRunIpEcho}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50"
              >
                {runningEcho ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5 text-violet-300" />}
                Run IP Echo Test
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.08] bg-[#0A0A12]/75 backdrop-blur-md p-5">
                <div className="text-xs text-zinc-500">Direct Clearnet IP</div>
                <div className="mt-2 font-mono-num text-xl font-semibold text-zinc-200">
                  {ipEcho?.directIp ?? '—'}
                </div>
                <div className="mt-1 font-mono-num text-xs text-zinc-500">
                  {ipEcho?.directMs !== null && ipEcho?.directMs !== undefined
                    ? `${ipEcho.directMs} ms direct`
                    : 'Baseline fetch'}
                </div>
              </div>
              <div className="rounded-xl border border-violet-400/30 bg-violet-500/[0.06] p-5">
                <div className="text-xs text-violet-300">Nym Mixnet Exit IP</div>
                <div className="mt-2 font-mono-num text-xl font-semibold text-white">
                  {ipEcho?.mixnetIp ?? '—'}
                </div>
                <div className="mt-1 font-mono-num text-xs text-zinc-400">
                  {ipEcho?.mixnetMs !== null && ipEcho?.mixnetMs !== undefined
                    ? `${ipEcho.mixnetMs} ms via IPR`
                    : '3-Hop Sphinx Exit'}
                </div>
              </div>
            </div>

            {ipEcho && (
              <div className="mt-4 flex items-center gap-2 text-sm">
                {ipEcho.verifiedDifferent ? (
                  <span className="inline-flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> Verified: Exit IP differs from direct IP (
                    {ipEcho.serviceUrl})
                  </span>
                ) : ipEcho.error ? (
                  <span className="inline-flex items-center gap-2 text-rose-300">
                    <XCircle className="h-4 w-4" /> {ipEcho.error}
                  </span>
                ) : (
                  <span className="text-zinc-400">Measured via {ipEcho.serviceUrl}</span>
                )}
              </div>
            )}
          </div>

          {/* Part 3 */}
          <div className="p-6 lg:p-14">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-mono-num text-xs uppercase tracking-widest text-zinc-500">
                  Part 3 · Anti-Bypass
                </div>
                <h2 className="mt-1 font-display text-xl font-semibold text-white">
                  CSP + Fail-Closed Leak Guard
                </h2>
              </div>
              <button
                type="button"
                onClick={handleAntiBypass}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-white hover:border-rose-400/40 hover:text-rose-200"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-rose-400" /> Trigger Leak Test
              </button>
            </div>

            <p className="text-sm leading-relaxed text-zinc-400">
              Our CSP header intentionally omits{' '}
              <code className="font-mono-num text-zinc-200">bsc-testnet-rpc.publicnode.com</code> from{' '}
              <code className="font-mono-num text-zinc-200">connect-src</code>, while{' '}
              <code className="font-mono-num text-zinc-200">installLeakGuard()</code> fails closed on
              any accidental clearnet <code className="font-mono-num">fetch</code> or{' '}
              <code className="font-mono-num">XHR</code> call.
            </p>

            {antiBypassRes && (
              <div
                className={`mt-5 rounded-xl border p-4 font-mono-num text-xs leading-relaxed ${
                  antiBypassRes.blocked
                    ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                }`}
              >
                <span className="inline-flex items-start gap-2">
                  <Shield className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {antiBypassRes.blocked ? 'BLOCKED SUCCESSFULLY: ' : ''}
                    {antiBypassRes.message}
                  </span>
                </span>
              </div>
            )}

            {leakEvents.length > 0 && (
              <div className="mt-3 font-mono-num text-xs text-zinc-500">
                Blocked leak attempts this session: <span className="text-white">{leakEvents.length}</span>{' '}
                (latest at {leakEvents[0].timestamp})
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full-Width Part 4: 3 Live BSC Testnet Flows */}
      <div className="w-full border-b border-white/[0.08]">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-12 lg:px-14">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono-num text-xs uppercase tracking-widest text-violet-300">
                Part 4 · Live Latency Benchmark
              </div>
              <h2 className="mt-1 font-display text-2xl font-semibold text-white">
                3 Real BSC Testnet Flows Over Nym Mixnet
              </h2>
              <p className="mt-1 font-mono-num text-xs text-zinc-500">
                {BSC_TESTNET_RPC_443} (HTTPS Port 443)
              </p>
            </div>

            <button
              type="button"
              disabled={runningFlows}
              onClick={handleRunBenchmark}
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#050507] transition hover:bg-zinc-200 disabled:opacity-50"
            >
              {runningFlows ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}
              {runningFlows ? 'Running 3 Live Flows...' : 'Run 3 Live BSC Testnet Flows'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(flows.length > 0
              ? flows
              : [
                  {
                    flowName: 'Flow 1 · Verify BSC Testnet',
                    rpcMethod: 'eth_chainId',
                    mixnetMs: null,
                    mixnetResult: 'Ready to execute via Nym',
                    status: 'ok' as const,
                  },
                  {
                    flowName: 'Flow 2 · Sync Latest Block',
                    rpcMethod: 'eth_blockNumber',
                    mixnetMs: null,
                    mixnetResult: 'Ready to execute via Nym',
                    status: 'ok' as const,
                  },
                  {
                    flowName: 'Flow 3 · Read OpenFourCore',
                    rpcMethod: 'eth_getCode (0xd6DAC...85Db)',
                    mixnetMs: null,
                    mixnetResult: 'Ready to execute via Nym',
                    status: 'ok' as const,
                  },
                ]
            ).map((f) => (
              <div key={f.flowName} className="rounded-xl border border-white/[0.08] bg-[#0A0A12]/75 backdrop-blur-md p-6">
                <div className="text-sm font-semibold text-white">{f.flowName}</div>
                <div className="mt-1 font-mono-num text-xs text-zinc-500">{f.rpcMethod}</div>
                <div className="mt-4 font-display text-3xl font-semibold text-white">
                  {f.mixnetMs !== null ? `${f.mixnetMs} ms` : '—'}
                </div>
                <div
                  className={`mt-2 font-mono-num text-xs ${
                    f.status === 'error' ? 'text-rose-400' : 'text-zinc-400'
                  }`}
                >
                  {f.mixnetResult}
                </div>
                {f.error && <p className="mt-1 font-mono-num text-xs text-rose-300">{f.error}</p>}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Full-Width Part 1: Outbound Flows Inventory */}
      <div className="mx-auto w-full max-w-[1440px] px-6 py-12 lg:px-14">
        <div className="mb-6">
          <div className="font-mono-num text-xs uppercase tracking-widest text-zinc-500">
            Part 1 · Complete Traffic Classification
          </div>
          <h2 className="mt-1 font-display text-2xl font-semibold text-white">
            Outbound Flows Inventory
          </h2>
        </div>

        <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0A0A12]/75 backdrop-blur-md">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs uppercase tracking-wider text-zinc-500">
                <th className="px-6 py-4">Destination</th>
                <th className="px-6 py-4">Route</th>
                <th className="px-6 py-4">Purpose &amp; Exception Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-zinc-300">
              <tr>
                <td className="px-6 py-4 font-mono-num text-xs sm:text-sm text-white">
                  bsc-testnet-rpc.publicnode.com:443
                </td>
                <td className="px-6 py-4">
                  <span className="rounded-full bg-violet-500/15 px-3 py-1 font-mono-num text-xs text-violet-300">
                    mixnet
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-400">
                  All BSC Testnet &amp; OpenFour JSON-RPC calls (port 443 exit compliant; port 8545 rejected by Nym exits)
                </td>
              </tr>
              <tr>
                <td className="px-6 py-4 font-mono-num text-xs sm:text-sm text-white">
                  api.ipify.org / icanhazip.com
                </td>
                <td className="px-6 py-4">
                  <span className="rounded-full bg-violet-500/15 px-3 py-1 font-mono-num text-xs text-violet-300">
                    mixnet + base
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-400">
                  Positive source-IP divergence proof only (Part 2)
                </td>
              </tr>
              <tr>
                <td className="px-6 py-4 font-mono-num text-xs sm:text-sm text-white">
                  validator.nymtech.net:443
                </td>
                <td className="px-6 py-4">
                  <span className="rounded-full bg-white/[0.08] px-3 py-1 font-mono-num text-xs text-zinc-300">
                    clearnet*
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-400">
                  Mandatory Nym topology &amp; IPR exit discovery bootstrap
                </td>
              </tr>
              <tr>
                <td className="px-6 py-4 font-mono-num text-xs sm:text-sm text-white">
                  wss://&lt;nym-gateway&gt;:9001
                </td>
                <td className="px-6 py-4">
                  <span className="rounded-full bg-white/[0.08] px-3 py-1 font-mono-num text-xs text-zinc-300">
                    clearnet*
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-400">
                  Mandatory encrypted Sphinx packet ingress tunnel
                </td>
              </tr>
              <tr>
                <td className="px-6 py-4 font-mono-num text-xs sm:text-sm text-white">
                  Same-origin /api/bsc-chain &amp; /api/verify-defense
                </td>
                <td className="px-6 py-4">
                  <span className="rounded-full bg-white/[0.08] px-3 py-1 font-mono-num text-xs text-zinc-300">
                    server-proxy
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-400">
                  Server-side public launchpad indexing &amp; eth_call defense probes (keeps browser RPC CSP strict)
                </td>
              </tr>
              <tr>
                <td className="px-6 py-4 font-mono-num text-xs sm:text-sm text-white">
                  MetaMask EIP-1193 Extension RPC
                </td>
                <td className="px-6 py-4">
                  <span className="rounded-full bg-amber-500/15 px-3 py-1 font-mono-num text-xs text-amber-200">
                    wallet-ext*
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-400">
                  User-signed BSC Testnet write txs broadcast via wallet extension&apos;s own configured RPC
                </td>
              </tr>
              <tr>
                <td className="px-6 py-4 font-mono-num text-xs sm:text-sm text-white">
                  fonts.googleapis.com / fonts.gstatic.com
                </td>
                <td className="px-6 py-4">
                  <span className="rounded-full bg-white/[0.08] px-3 py-1 font-mono-num text-xs text-zinc-300">
                    static-font
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-400">
                  Public Space Grotesk / Inter / JetBrains Mono stylesheets (zero wallet or tx metadata)
                </td>
              </tr>
              <tr>
                <td className="px-6 py-4 font-mono-num text-xs sm:text-sm text-white">
                  Same-origin /zk/*.wasm, *.zkey
                </td>
                <td className="px-6 py-4">
                  <span className="rounded-full bg-white/[0.08] px-3 py-1 font-mono-num text-xs text-zinc-300">
                    static
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-400">
                  Public Groth16 artifacts; zero user secrets leave the browser
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
