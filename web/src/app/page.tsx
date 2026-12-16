'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Wallet, ExternalLink, Menu, X } from 'lucide-react';
import { QuantumParticleScene, type SculptureMode } from '@/components/QuantumParticleScene';
import { CustomCursor } from '@/components/CustomCursor';
import { OverviewSection, type NavPage } from '@/components/OverviewSection';
import { FairLaunchStudio } from '@/components/FairLaunchStudio';
import { AnonymousClubPanel } from '@/components/AnonymousClubPanel';
import { NymRoutingPanel } from '@/components/NymRoutingPanel';
import { ArchitectureAuditPanel } from '@/components/ArchitectureAuditPanel';
import { JuiceLogo } from '@/components/JuiceLogo';
import { NoticeBanner } from '@/components/NoticeBanner';
import { toUserNotice, type UserNotice } from '@/lib/friendlyErrors';
import { loadSnapshot, type GeneratedZKProof, type SnapshotData } from '@/lib/zkProver';
import { installLeakGuard, type TunnelStatus } from '@/lib/nymMixnet';

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      on?: (event: string, listener: (...args: unknown[]) => void) => void;
      removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
    };
  }
}

export default function HomePage() {
  const [activePage, setActivePage] = useState<NavPage>('overview');
  const [sculptureMode, setSculptureMode] = useState<SculptureMode>('auto');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [snapshot, setSnapshot] = useState<SnapshotData | null>(null);
  const [snapshotNotice, setSnapshotNotice] = useState<UserNotice | null>(null);
  const [walletNotice, setWalletNotice] = useState<UserNotice | null>(null);

  const [connectedWallet, setConnectedWallet] = useState<string | null>(null);
  const [latestLaunchProof, setLatestLaunchProof] = useState<GeneratedZKProof | null>(null);

  const [tunnelStatus, setTunnelStatus] = useState<TunnelStatus>('idle');
  const [setupMs, setSetupMs] = useState<number | null>(null);

  useEffect(() => {
    installLeakGuard();
    // Restore requested tab (e.g., after rotating a fresh Nym exit node worker)
    try {
      const requestedTab = sessionStorage.getItem('juice_open_tab') as NavPage | null;
      if (
        requestedTab &&
        (['overview', 'launch', 'club', 'nym', 'audit'] as NavPage[]).includes(requestedTab)
      ) {
        setActivePage(requestedTab);
        sessionStorage.removeItem('juice_open_tab');
      }
    } catch {
      // ignore storage errors
    }
    loadSnapshot()
      .then(setSnapshot)
      .catch((err) =>
        setSnapshotNotice(toUserNotice(err, 'Could Not Load Privacy Snapshot'))
      );

    const eth = typeof window !== 'undefined' ? window.ethereum : undefined;
    if (!eth) return;

    // Sync already-authorized wallet on load & listen to MetaMask account/chain switches
    eth
      .request({ method: 'eth_accounts' })
      .then((accs) => {
        const list = accs as string[];
        if (list?.[0]) setConnectedWallet(list[0]);
      })
      .catch(() => {});

    const onAccountsChanged = (accs: unknown) => {
      const list = Array.isArray(accs) ? (accs as string[]) : [];
      setConnectedWallet(list[0] ?? null);
      setLatestLaunchProof(null);
    };
    const onChainChanged = () => {
      setLatestLaunchProof(null);
    };

    eth.on?.('accountsChanged', onAccountsChanged);
    eth.on?.('chainChanged', onChainChanged);
    return () => {
      eth.removeListener?.('accountsChanged', onAccountsChanged);
      eth.removeListener?.('chainChanged', onChainChanged);
    };
  }, []);

  function navigate(page: NavPage) {
    setActivePage(page);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }

  async function handleConnectWallet() {
    setWalletNotice(null);
    if (typeof window === 'undefined' || !window.ethereum) {
      setWalletNotice({
        tone: 'info',
        title: 'Wallet Extension Not Detected',
        message: 'Install MetaMask or Rabby in your browser to sign live BSC Testnet transactions.',
        hint: 'You can still try Groth16 proofs, Holder Club, and Nym Mixnet right now without a wallet.',
      });
      return;
    }
    try {
      const accounts = (await window.ethereum.request({
        method: 'eth_requestAccounts',
      })) as string[];
      if (accounts?.[0]) {
        setConnectedWallet(accounts[0]);
      }
    } catch (err) {
      setWalletNotice(toUserNotice(err, 'Wallet Connection Canceled'));
    }
  }

  const navItems: { id: NavPage; label: string }[] = [
    { id: 'overview', label: 'OVERVIEW' },
    { id: 'launch', label: 'LAUNCH STUDIO' },
    { id: 'club', label: 'HOLDER CLUB' },
    { id: 'nym', label: 'NYM MIXNET' },
    { id: 'audit', label: 'DOCS' },
  ];

  return (
    <div className="relative flex min-h-screen w-full flex-col">
      {/* 7,500-Particle Real-Time Three.js WebGL Background */}
      <QuantumParticleScene
        pageMode={activePage === 'overview' ? 'overview' : 'workspace'}
        manualMode={sculptureMode}
      />
      <CustomCursor />

      {/* Ultra-Minimal Floating Obsidian Navbar */}
      <header className="sticky top-0 z-50 w-full border-b border-[#F5C400]/[0.1] bg-[#050506]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] w-full max-w-[1440px] items-center justify-between gap-4 px-6 lg:px-16">
          {/* Geometric Juice Brand */}
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="flex shrink-0 items-center gap-3 whitespace-nowrap text-left transition hover:opacity-90"
          >
            <JuiceLogo className="h-8 w-8 shrink-0" />
            <span className="flex flex-col leading-none">
              <span className="font-display text-[15px] font-bold tracking-[0.2em] text-white">
                JUICE
              </span>
              <span className="mt-0.5 font-mono-num text-[9px] tracking-[0.14em] text-[#F5B942]/80">
                juicebnb.xyz
              </span>
            </span>
          </button>

          {/* Uppercase Tracked Micro-Links */}
          <nav className="hidden items-center gap-7 lg:flex" aria-label="Main Navigation">
            {navItems.map((item) => {
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`shrink-0 whitespace-nowrap font-mono-num text-[11px] font-medium tracking-[0.18em] transition ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <span className="relative py-1">
                    {item.label}
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-[#FFE14D] to-[#D98A00]" />
                    )}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Right GitHub + Gold Pill CTA */}
          <div className="flex shrink-0 items-center gap-2.5">
            <a
              href="https://github.com/123456ganz/juice"
              target="_blank"
              rel="noreferrer"
              aria-label="Juice GitHub Repository"
              title="GitHub: 123456ganz/juice"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-zinc-300 transition hover:border-[#F5C400]/60 hover:bg-[#F5C400]/10 hover:text-[#FFE14D]"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.08 11.08 0 0 1 5.79 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
              </svg>
            </a>

            <button
              type="button"
              onClick={handleConnectWallet}
              className="juice-pill-glow inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#FFE14D] via-[#F5C400] to-[#F0B90B] px-5 py-2 text-xs font-bold tracking-wider text-[#050506] transition hover:brightness-105"
            >
              <Wallet className="h-3.5 w-3.5 shrink-0" />
              {connectedWallet
                ? `${connectedWallet.slice(0, 6)}...${connectedWallet.slice(-4)}`
                : 'CONNECT WALLET'}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle Menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-zinc-200 lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-white/[0.08] bg-[#09090B]/95 px-6 py-4 backdrop-blur-xl lg:hidden">
            <div className="flex flex-col gap-1.5">
              {navItems.map((item) => {
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`rounded-lg px-4 py-2.5 text-left font-mono-num text-xs tracking-[0.18em] ${
                      active
                        ? 'bg-[#F0B90B]/15 text-[#FFE14D]'
                        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <a
                href="https://github.com/123456ganz/juice"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-between rounded-lg px-4 py-2.5 font-mono-num text-xs tracking-[0.18em] text-[#F5C400] hover:bg-white/[0.04]"
              >
                GITHUB REPO <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="relative z-10 w-full flex-1">
        {(walletNotice || snapshotNotice) && (
          <div className="mx-auto max-w-[1440px] space-y-2.5 px-6 pt-5 lg:px-16">
            {walletNotice && (
              <NoticeBanner notice={walletNotice} onDismiss={() => setWalletNotice(null)} />
            )}
            {snapshotNotice && (
              <NoticeBanner notice={snapshotNotice} onDismiss={() => setSnapshotNotice(null)} />
            )}
          </div>
        )}

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35 }}
          className="w-full"
        >
          <div className={activePage === 'overview' ? 'block' : 'hidden'}>
            <OverviewSection
              onNavigate={navigate}
              sculptureMode={sculptureMode}
              onSculptureModeChange={setSculptureMode}
              nymConnected={tunnelStatus === 'connected'}
              zkReady={Boolean(snapshot)}
            />
          </div>

          <div className={activePage === 'launch' ? 'block' : 'hidden'}>
            <FairLaunchStudio
              snapshot={snapshot}
              connectedWallet={connectedWallet}
              nymConnected={tunnelStatus === 'connected'}
              onProofGenerated={setLatestLaunchProof}
              onGoToNym={() => navigate('nym')}
            />
          </div>

          <div className={activePage === 'club' ? 'block' : 'hidden'}>
            <AnonymousClubPanel
              snapshot={snapshot}
              connectedWallet={connectedWallet}
              launchNullifier={latestLaunchProof?.nullifierHash ?? null}
            />
          </div>

          <div className={activePage === 'nym' ? 'block' : 'hidden'}>
            <NymRoutingPanel
              isActive={activePage === 'nym'}
              connectedWallet={connectedWallet}
              tunnelStatus={tunnelStatus}
              setupMs={setupMs}
              onTunnelStateChange={(st, ms) => {
                setTunnelStatus(st);
                if (ms !== null) setSetupMs(ms);
              }}
            />
          </div>

          <div className={activePage === 'audit' ? 'block' : 'hidden'}>
            <ArchitectureAuditPanel />
          </div>
        </motion.div>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 w-full border-t border-white/[0.06] bg-[#050506]/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-7 text-xs text-zinc-500 lg:px-16">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 font-display font-bold tracking-[0.2em] text-white">
              <JuiceLogo className="h-5 w-5 shrink-0" />
              JUICE
            </span>
            <span>·</span>
            <a
              href="https://juicebnb.xyz"
              target="_blank"
              rel="noreferrer"
              className="font-mono-num text-[#F5B942] transition hover:text-amber-300"
            >
              juicebnb.xyz
            </a>
            <span>·</span>
            <span>MIT License · Built for BNB Chain Privacy Hackathon (Four.meme + Nym)</span>
          </div>
          <div className="flex items-center gap-6 font-mono-num text-[11px]">
            <a
              href="https://github.com/123456ganz/juice"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[#F5C400] transition hover:text-[#FFE14D]"
            >
              GitHub <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="https://github.com/four-meme-community/openfour-docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-zinc-400 transition hover:text-[#FFE14D]"
            >
              OpenFour Docs <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="https://nym.com/docs/developers/mix-fetch"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-zinc-400 transition hover:text-[#FFE14D]"
            >
              Nym mix-fetch <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
