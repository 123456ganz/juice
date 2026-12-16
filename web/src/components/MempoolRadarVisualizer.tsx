'use client';

import { ShieldCheck, ShieldAlert, Radio, Radar } from 'lucide-react';

export type RadarPulseState = 'standby' | 'zk_buy' | 'theft_blocked' | 'sybil_blocked';

interface MempoolRadarVisualizerProps {
  pulseState: RadarPulseState;
  nymConnected: boolean;
  lastBuyer?: string;
}

export function MempoolRadarVisualizer({
  pulseState,
  nymConnected,
  lastBuyer,
}: MempoolRadarVisualizerProps) {
  const threats = [
    {
      bot: 'MEV-Sniper #04',
      vector: 'Mempool Proof Copy',
      status:
        pulseState === 'theft_blocked'
          ? 'ATTACK DEFLECTED'
          : pulseState === 'zk_buy'
            ? 'BLOCKED (RECIPIENT BOUND)'
            : 'MONITORING',
      alert: pulseState === 'theft_blocked',
      safe: pulseState === 'zk_buy',
    },
    {
      bot: 'WhaleCopy-Spider',
      vector: 'Main Wallet Link Scan',
      status:
        pulseState === 'sybil_blocked'
          ? 'SYBIL CAP ENFORCED'
          : pulseState === 'zk_buy'
            ? '0% WALLET MATCH'
            : 'IDLE',
      alert: pulseState === 'sybil_blocked',
      safe: pulseState === 'zk_buy',
    },
    {
      bot: 'RPC-IP-Correlator',
      vector: 'Network Metadata Probe',
      status: nymConnected ? 'BLINDED (NYM 3-HOP)' : 'CSP + LEAK GUARD',
      alert: false,
      safe: nymConnected,
    },
  ];

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#07070D]/80 p-5 backdrop-blur-md">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radar className="h-4 w-4 text-violet-400" />
          <span className="font-mono-num text-xs font-semibold uppercase tracking-widest text-zinc-300">
            Live Mempool Defense Radar
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono-num text-[11px] font-medium ${
            pulseState === 'theft_blocked' || pulseState === 'sybil_blocked'
              ? 'bg-rose-500/15 text-rose-300'
              : pulseState === 'zk_buy'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-white/[0.06] text-zinc-400'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              pulseState === 'theft_blocked' || pulseState === 'sybil_blocked'
                ? 'bg-rose-400 animate-ping'
                : pulseState === 'zk_buy'
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-violet-400'
            }`}
          />
          {pulseState === 'theft_blocked'
            ? 'THEFT DEFLECTED'
            : pulseState === 'sybil_blocked'
              ? 'SYBIL BLOCKED'
              : pulseState === 'zk_buy'
                ? 'SHIELD ACTIVE'
                : 'ARMED'}
        </span>
      </div>

      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
        {/* Animated SVG Radar Scope */}
        <div className="relative mx-auto flex h-32 w-32 items-center justify-center sm:col-span-4">
          <svg viewBox="0 0 120 120" className="h-full w-full">
            <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
            <circle cx="60" cy="60" r="35" fill="none" stroke="rgba(167,139,250,0.16)" strokeWidth="1" />
            <circle cx="60" cy="60" r="18" fill="none" stroke="rgba(245,185,66,0.22)" strokeWidth="1" />
            <line x1="60" y1="8" x2="60" y2="112" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
            <line x1="8" y1="60" x2="112" y2="60" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />

            {/* Rotating Sweep Beam */}
            <g className="origin-center animate-[spin_5s_linear_infinite]">
              <path
                d="M60 60 L60 8 A52 52 0 0 1 105 34 Z"
                fill="url(#radarGrad)"
                opacity="0.65"
              />
            </g>

            {/* Deflected Bot Blips */}
            <circle
              cx="92"
              cy="34"
              r={pulseState === 'theft_blocked' ? '4.5' : '2.8'}
              fill={pulseState === 'theft_blocked' ? '#FB7185' : '#A78BFA'}
            />
            <circle
              cx="28"
              cy="84"
              r={pulseState === 'sybil_blocked' ? '4.5' : '2.8'}
              fill={pulseState === 'sybil_blocked' ? '#FB7185' : '#F5B942'}
            />
            <circle cx="60" cy="60" r="4" fill="#34D399" />

            <defs>
              <linearGradient id="radarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Bot Intercept Feed */}
        <div className="space-y-2 sm:col-span-8">
          {threats.map((t) => (
            <div
              key={t.bot}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                t.alert
                  ? 'border-rose-500/40 bg-rose-500/10'
                  : t.safe
                    ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                    : 'border-white/[0.06] bg-white/[0.02]'
              }`}
            >
              <div>
                <div className="font-mono-num font-semibold text-white">{t.bot}</div>
                <div className="text-[11px] text-zinc-400">{t.vector}</div>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-mono-num text-[10px] font-semibold ${
                  t.alert
                    ? 'text-rose-300'
                    : t.safe
                      ? 'text-emerald-300'
                      : 'text-zinc-400'
                }`}
              >
                {t.alert ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : t.safe ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <Radio className="h-3 w-3" />
                )}
                {t.status}
              </span>
            </div>
          ))}
          {lastBuyer && (
            <div className="pt-0.5 font-mono-num text-[11px] text-zinc-500">
              Protected Target: <span className="text-zinc-300">{lastBuyer.slice(0, 14)}...</span> · Main Wallet Link:{' '}
              <span className="text-emerald-300">0.00%</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
