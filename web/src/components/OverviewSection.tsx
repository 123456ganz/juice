'use client';

import { ArrowRight, ArrowUpRight, ShieldCheck, Award, Radio, Layers } from 'lucide-react';
import type { SculptureMode } from './QuantumParticleScene';

export type NavPage = 'overview' | 'launch' | 'club' | 'nym' | 'audit';

interface OverviewSectionProps {
  onNavigate: (page: NavPage) => void;
  sculptureMode: SculptureMode;
  onSculptureModeChange: (mode: SculptureMode) => void;
  nymConnected: boolean;
  zkReady: boolean;
}

export function OverviewSection({
  onNavigate,
  sculptureMode,
  onSculptureModeChange,
  nymConnected,
  zkReady,
}: OverviewSectionProps) {
  return (
    <div className="w-full">
      {/* ===================================================================
          ACT 1: 100vh Asymmetric Split Hero
          Left: Monumental tight-tracked editorial copy + Electric Violet CTA
          Right: Live 7,500-Particle 3D WebGL Neural ZK Dome (background canvas)
          Bottom-Center: Floating Glass Morph Toggle Pill
      =================================================================== */}
      <section className="relative flex min-h-[calc(100vh-4.5rem)] w-full flex-col justify-between">
        <div className="mx-auto flex w-full max-w-[1440px] flex-1 items-center px-6 py-16 lg:px-16">
          <div className="max-w-xl">
            <div className="mb-5 font-mono-num text-xs font-medium uppercase tracking-[0.26em] text-[#F5C400]">
              Juice · Zero-Knowledge Launch Engine · BNB Chain
            </div>

            <h1 className="font-display text-5xl font-semibold leading-[1.02] tracking-[-0.04em] text-white sm:text-6xl lg:text-[74px]">
              Private moves.
              <br />
              Public memes.
            </h1>

            <p className="mt-6 max-w-md text-base leading-relaxed text-zinc-400 sm:text-lg">
              Join early <span className="text-zinc-200">OpenFour</span> memecoin and{' '}
              <span className="text-zinc-200">4STOCK</span> launches from a fresh wallet. Verify
              eligibility locally with <span className="text-zinc-200">Groth16 proofs</span> and
              shield RPC metadata over the <span className="text-zinc-200">Nym Mixnet</span>.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('launch')}
                className="juice-pill-glow inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#FFE14D] via-[#F5C400] to-[#F0B90B] px-7 py-3.5 text-sm font-bold tracking-wide text-[#050506] transition hover:brightness-105"
              >
                LAUNCH STUDIO
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('nym')}
                className="inline-flex items-center gap-2 rounded-full border border-[#F5C400]/25 bg-white/[0.03] px-6 py-3.5 text-sm font-medium text-zinc-200 backdrop-blur-md transition hover:border-[#F5C400]/65 hover:text-[#FFE14D]"
              >
                NYM ROUTING
                <ArrowUpRight className="h-4 w-4 text-[#F5C400]" />
              </button>
            </div>

            {/* Minimal Live Telemetry Line */}
            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono-num text-xs text-zinc-500">
              <span className="inline-flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FFE14D]" />
                {zkReady ? 'Groth16 WASM Ready' : 'Loading Circuit'}
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F0B90B]" />
                OpenFour Mainnet &amp; Testnet Fork Verified · 26/26 Tests · 6/6 Sourcify
              </span>
              <span className="inline-flex items-center gap-2">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    nymConnected ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'
                  }`}
                />
                {nymConnected ? 'Nym Mixnet Active' : 'Zero-VPS Mixnet'}
              </span>
              <a
                href="https://github.com/123456ganz/juice"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-zinc-400 transition hover:text-[#FFE14D]"
              >
                Open Source (GitHub)
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* Bottom-Center Floating Glass Morph Switcher (inspired by Panel 4's Morning/Night pill) */}
        <div className="mx-auto mb-8 flex max-w-[calc(100%-2rem)] flex-wrap items-center justify-center gap-1 rounded-full border border-white/12 bg-black/55 p-1.5 backdrop-blur-xl">
          {(
            [
              { id: 'auto', label: 'Scroll Choreography' },
              { id: 'dome', label: 'ZK Dome' },
              { id: 'torus', label: 'Nym Torus' },
              { id: 'starfield', label: 'Starfield' },
            ] as { id: SculptureMode; label: string }[]
          ).map((opt) => {
            const active = sculptureMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSculptureModeChange(opt.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#F5C400] text-[#050506] shadow-[0_0_22px_rgba(240,185,11,0.5)]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* ===================================================================
          ACT 2: 90vh Scroll Section — 3D Torus Glides LEFT, Editorial Copy RIGHT
      =================================================================== */}
      <section className="relative flex min-h-[85vh] w-full items-center border-t border-white/[0.06]">
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-12 px-6 py-24 lg:grid-cols-12 lg:px-16">
          {/* Left Spacer for 3D Torus Sculpture */}
          <div className="hidden lg:col-span-6 lg:block" />

          {/* Right-Aligned Editorial Copy */}
          <div className="lg:col-span-6">
            <div className="font-mono-num text-xs font-medium uppercase tracking-[0.26em] text-[#F5C400]">
              Native OpenFourCore · Slot 3 + Slot 5
            </div>

            <h2 className="mt-4 font-display text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
              Trade with conviction.
              <br />
              <span className="text-zinc-500">Never dox your wallet.</span>
            </h2>

            <p className="mt-6 max-w-lg text-base leading-relaxed text-zinc-400 sm:text-lg">
              Your browser generates a Groth16 proof bound cryptographically to a fresh buyer
              wallet. <code className="font-mono-num text-zinc-200">ZKPrivacyTradeModule</code>{' '}
              verifies it directly inside{' '}
              <code className="font-mono-num text-zinc-200">OpenFourCore.buy(..., proof)</code>,
              enforcing per-identity BNB caps with zero link to your main holdings.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-6 border-t border-white/[0.08] pt-8 sm:grid-cols-2">
              <div>
                <div className="font-display text-2xl font-semibold text-white">Recipient Bound</div>
                <p className="mt-1 text-sm text-zinc-400">
                  Mempool bots copying your proof are automatically rejected on-chain.
                </p>
              </div>
              <div>
                <div className="font-display text-2xl font-semibold text-white">Nym 3-Hop RPC</div>
                <p className="mt-1 text-sm text-zinc-400">
                  Port-443 BSC Testnet traffic routed via Sphinx mix layers — zero VPS.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          ACT 3: Centered Manifesto over Dispersed 3D Starfield + Workspace Portals
      =================================================================== */}
      <section className="relative w-full border-t border-white/[0.06] py-28">
        <div className="mx-auto max-w-4xl px-6 text-center lg:px-12">
          <div className="font-mono-num text-xs uppercase tracking-[0.26em] text-zinc-500">
            The Problem We Solve
          </div>
          <p className="mt-6 font-display text-3xl font-medium leading-[1.28] tracking-[-0.02em] text-zinc-500 sm:text-4xl lg:text-[42px]">
            <span className="text-white">This is on-chain launches today.</span> Every whale
            wallet tracked in real time, every early entry copied by mempool bots, and every RPC
            request quietly logging your IP address.{' '}
            <span className="text-white">Juice closes both leaks at once.</span>
          </p>
        </div>

        {/* Sleek Interactive Workspace Portals */}
        <div className="mx-auto mt-20 grid max-w-[1440px] grid-cols-1 gap-5 px-6 sm:grid-cols-2 lg:grid-cols-4 lg:px-16">
          {[
            {
              page: 'launch' as NavPage,
              icon: ShieldCheck,
              kicker: '01 · OPENFOUR',
              title: 'Launch Studio',
              desc: 'Generate real Groth16 WASM proofs, execute OpenFourCore.buy(), and run live mempool & Sybil attack tests.',
            },
            {
              page: 'club' as NavPage,
              icon: Award,
              kicker: '02 · ZK ACCESS',
              title: 'Holder Club',
              desc: 'Prove 4STOCK basket tiers for anonymous token-gated communities and verify proofs independently.',
            },
            {
              page: 'nym' as NavPage,
              icon: Radio,
              kicker: '03 · MIXNET',
              title: 'Nym Routing',
              desc: 'Connect smolmix-wasm in-browser, prove IP divergence, test Leak Guard, and benchmark 3 BSC Testnet flows.',
            },
            {
              page: 'audit' as NavPage,
              icon: Layers,
              kicker: '04 · SECURITY',
              title: 'Architecture',
              desc: 'Inspect OpenFour 6-slot integration, threat model matrix, prior work attribution, and simulation labels.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.page}
                type="button"
                onClick={() => onNavigate(item.page)}
                className="obsidian-glass group flex flex-col justify-between rounded-2xl p-7 text-left transition duration-300 hover:-translate-y-1 hover:border-[#F5C400]/50"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-[11px] tracking-[0.2em] text-zinc-500">
                      {item.kicker}
                    </span>
                    <Icon className="h-5 w-5 text-zinc-400 transition group-hover:text-[#F5C400]" />
                  </div>
                  <h3 className="mt-5 font-display text-xl font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">{item.desc}</p>
                </div>

                <div className="mt-7 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#F5C400] transition group-hover:translate-x-1 group-hover:text-[#FFE14D]">
                  Open
                  <ArrowRight className="h-3.5 w-3.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
