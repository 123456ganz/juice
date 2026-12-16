'use client';

import { useEffect, useState } from 'react';
import {
  Award,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Sparkles,
  SearchCheck,
  RefreshCw,
  Copy,
  Check,
  Share2,
  ExternalLink,
} from 'lucide-react';
import {
  generateEligibilityProof,
  generateRandomFreshWallet,
  verifyExternalProof,
  type GeneratedZKProof,
  type SnapshotData,
} from '@/lib/zkProver';
import { claimAnonymousClubPassOnChain, DEPLOYED } from '@/lib/bscOnChain';
import { JuiceLogo } from '@/components/JuiceLogo';

interface AnonymousClubPanelProps {
  snapshot: SnapshotData | null;
  connectedWallet?: string | null;
  launchNullifier?: string | null;
}

const DEFAULT_EPOCHS = ['20261215', '20261216', '20261217'];

export function AnonymousClubPanel({
  snapshot,
  connectedWallet,
  launchNullifier,
}: AnonymousClubPanelProps) {
  const [holderId, setHolderId] = useState('whale-alpha');
  const [minThreshold, setMinThreshold] = useState(10000);
  const [clubEpoch, setClubEpoch] = useState<string>('20261216');
  const [freshClaimant, setFreshClaimant] = useState<string>(
    connectedWallet || '0x4c18e9b2f7a3d0190c31a6e08d72f4b15e29a108'
  );
  const [clubProof, setClubProof] = useState<GeneratedZKProof | null>(null);
  const [proving, setProving] = useState(false);
  const [claimingOnChain, setClaimingOnChain] = useState(false);
  const [claimTxHash, setClaimTxHash] = useState<string | null>(null);
  const [claimStatus, setClaimStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedBundle, setCopiedBundle] = useState(false);

  useEffect(() => {
    if (connectedWallet) {
      setFreshClaimant(connectedWallet);
      setClubProof(null);
    }
  }, [connectedWallet]);

  // Paste-JSON Third-Party Judge Verifier
  const [pastedJson, setPastedJson] = useState<string>('');
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    tamperDefensePassed?: boolean;
    verifyMs: number;
    detail: string;
  } | null>(null);

  const holder = snapshot?.holders.find((h) => h.id === holderId) ?? snapshot?.holders[0] ?? null;

  const tierTitle =
    minThreshold >= 10000
      ? 'WHALE 4STOCK VIP'
      : minThreshold >= 1000
        ? 'SILVER ECOSYSTEM'
        : 'BRONZE COMMUNITY';

  function serializeShareBundle(p: GeneratedZKProof) {
    return JSON.stringify(
      {
        protocol: 'Juice-Groth16-v1',
        domain: 'https://juicebnb.xyz',
        claim: `${tierTitle} (>= ${p.minThreshold.toLocaleString()} pts)`,
        epochScope: p.launchScope,
        freshHolder: p.boundRecipient,
        nullifierHash: p.nullifierHash,
        publicSignals: p.publicSignals,
        proof: p.proof,
      },
      null,
      2
    );
  }

  async function handleGenerateClubPass() {
    if (!snapshot || !holder) return;
    setProving(true);
    setClaimStatus(null);
    setClaimTxHash(null);
    setVerifyResult(null);
    try {
      const proof = await generateEligibilityProof({
        holder,
        merkleRoot: snapshot.merkleRoot,
        minThreshold,
        launchScope: clubEpoch,
        recipientAddress: freshClaimant,
      });
      setClubProof(proof);
      setPastedJson(serializeShareBundle(proof));
    } catch (err) {
      setClaimStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed to generate club proof.',
      });
    } finally {
      setProving(false);
    }
  }

  async function handleClaimPassOnChain() {
    if (!clubProof) return;
    setClaimingOnChain(true);
    setClaimStatus(null);
    try {
      const { txHash } = await claimAnonymousClubPassOnChain({
        pA: clubProof.pA,
        pB: clubProof.pB,
        pC: clubProof.pC,
        nullifierHash: clubProof.nullifierHash,
        minThreshold: clubProof.minThreshold,
        clubEpoch,
        boundRecipient: clubProof.boundRecipient,
      });
      setClaimTxHash(txHash);
      setClaimStatus({
        ok: true,
        msg: `ON-CHAIN PASS MINTED: ${tierTitle} verified on BSC Testnet (Epoch #${clubEpoch}) with 0% main-wallet link!`,
      });
    } catch (err) {
      const m = err instanceof Error ? err.message : 'On-chain club pass claim failed.';
      setClaimStatus({
        ok: false,
        msg: m.includes('ClubPassAlreadyClaimed')
          ? `REJECTED ON-CHAIN: ClubPassAlreadyClaimed() — Identity already claimed Epoch #${clubEpoch}. Switch epoch to test a new claim!`
          : m,
      });
    } finally {
      setClaimingOnChain(false);
    }
  }

  async function handleCopyShareBundle() {
    if (!clubProof) return;
    try {
      await navigator.clipboard?.writeText(serializeShareBundle(clubProof));
      setCopiedBundle(true);
      setTimeout(() => setCopiedBundle(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS context
    }
  }

  async function handleVerifyPastedBundle(tamper: boolean) {
    let parsed: { proof?: Record<string, unknown>; publicSignals?: string[] };
    try {
      parsed = JSON.parse(pastedJson) as {
        proof?: Record<string, unknown>;
        publicSignals?: string[];
      };
    } catch {
      setVerifyResult({
        valid: false,
        verifyMs: 0,
        detail: 'Malformed JSON — paste a valid Juice Proof Card JSON bundle.',
      });
      return;
    }

    if (!parsed?.proof || !Array.isArray(parsed.publicSignals) || parsed.publicSignals.length !== 5) {
      setVerifyResult({
        valid: false,
        verifyMs: 0,
        detail: 'Invalid bundle format: requires proof + exactly 5 publicSignals.',
      });
      return;
    }

    const signals = [...parsed.publicSignals];
    if (tamper) {
      try {
        signals[2] = (BigInt(signals[2]) + 1n).toString();
      } catch {
        setVerifyResult({
          valid: false,
          verifyMs: 0,
          detail: 'Invalid numeric threshold in publicSignals[2].',
        });
        return;
      }
    }

    const res = await verifyExternalProof(parsed.proof, signals, snapshot?.merkleRoot);
    const provenFloor = Number(signals[2] || 0).toLocaleString();
    const tamperDefensePassed = tamper && !res.valid;
    setVerifyResult({
      valid: res.valid,
      tamperDefensePassed,
      verifyMs: res.verifyMs,
      detail: res.valid
        ? `GROTH16 VALID (Verified in ${res.verifyMs}ms · Canonical Root Matched · Proven Floor >= ${provenFloor} pts) — Eligible with 0% wallet link!`
        : tamperDefensePassed
          ? `ANTI-FORGERY DEFENSE PASSED (${res.verifyMs}ms) — Groth16 cryptographically rejected the tampered +1 threshold! Forged proofs cannot bypass verification.`
          : `GROTH16 REJECTED (${res.reason || 'Invalid proof or untrusted root'})`,
    });
  }

  return (
    <div className="w-full">
      {/* Full-Width Header Band */}
      <div className="w-full border-b border-white/[0.08] bg-[#09090B]/70 backdrop-blur-md">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-10 lg:px-14">
          <div className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#F5C400]">
            Selective-Disclosure Portfolio Proof · Live BSC Testnet Epoch #{clubEpoch}
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Anonymous Holder Club &amp; Whale Card
          </h1>
          <p className="mt-2 max-w-2xl text-base text-zinc-400">
            Mint a shareable, cryptographically verifiable Anonymous Whale Card proving your
            4STOCK / Four.meme tier — and let anyone verify the JSON proof independently.
          </p>
        </div>
      </div>

      {/* Full-Width Split Pane */}
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left: Claim Pass + Holographic Anonymous Whale Card */}
        <div className="space-y-6 p-6 lg:col-span-7 lg:p-14">
          <div className="flex items-center gap-2.5">
            <Award className="h-5 w-5 text-[#F5C400]" />
            <h2 className="font-display text-xl font-semibold text-white">
              Generate Shareable Anonymous Proof Card
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-zinc-300">
                Private Portfolio Witness (On-Chain Merkle Leaf)
              </label>
              <select
                value={holderId}
                onChange={(e) => {
                  setHolderId(e.target.value);
                  setClubProof(null);
                }}
                className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/85 px-4 py-3 text-sm text-white backdrop-blur-md outline-none focus:border-[#F5C400]"
              >
                {(snapshot?.holders ?? []).map((h) => (
                  <option key={h.id} value={h.id} className="bg-[#0D0D10]">
                    {h.label.replace(' (Synthetic Demo)', '')} ({h.holdingBalance.toLocaleString()} pts)
                  </option>
                ))}
              </select>
              {holder && (
                <p className="mt-2 font-mono-num text-xs text-zinc-500">
                  Hidden basket: {holder.basketBreakdown}
                </p>
              )}
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-zinc-300">
                Public Tier Claim (Exact Balance Hidden)
              </label>
              <select
                value={minThreshold}
                onChange={(e) => {
                  setMinThreshold(Number(e.target.value));
                  setClubProof(null);
                }}
                className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/85 px-4 py-3 text-sm text-white backdrop-blur-md outline-none focus:border-[#F5C400]"
              >
                <option value={100} className="bg-[#0D0D10]">
                  Bronze Club · Prove Basket ≥ 100
                </option>
                <option value={1000} className="bg-[#0D0D10]">
                  Silver Club · Prove Basket ≥ 1,000
                </option>
                <option value={10000} className="bg-[#0D0D10]">
                  Whale 4STOCK VIP · Prove Basket ≥ 10,000
                </option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-medium text-zinc-300">
                  Anonymous Fresh Wallet (Must Match MetaMask for On-Chain Claim)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setFreshClaimant(connectedWallet || generateRandomFreshWallet());
                    setClubProof(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />{' '}
                  {connectedWallet ? 'Use Connected Wallet' : 'Randomize Address'}
                </button>
              </div>
              <input
                type="text"
                value={freshClaimant}
                onChange={(e) => {
                  setFreshClaimant(e.target.value);
                  setClubProof(null);
                }}
                className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/85 px-4 py-3 font-mono-num text-sm text-white backdrop-blur-md outline-none focus:border-[#F5C400]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-zinc-300">
                Club Epoch Scope
              </label>
              <select
                value={clubEpoch}
                onChange={(e) => {
                  setClubEpoch(e.target.value);
                  setClubProof(null);
                  setClaimTxHash(null);
                }}
                className="w-full rounded-xl border border-white/12 bg-[#0D0D10]/85 px-4 py-3 font-mono-num text-sm text-white outline-none focus:border-[#F5C400]"
              >
                {DEFAULT_EPOCHS.map((ep) => (
                  <option key={ep} value={ep} className="bg-[#0D0D10]">
                    Epoch #{ep}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={proving || !snapshot}
              onClick={handleGenerateClubPass}
              className="juice-pill-glow inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#FFE14D] via-[#F5C400] to-[#F0B90B] px-6 py-3 text-sm font-bold text-[#050506] transition hover:brightness-105 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {proving ? 'Generating Proof Card...' : '1. Generate Anonymous Whale Card'}
            </button>
            <button
              type="button"
              disabled={!clubProof || claimingOnChain}
              onClick={handleClaimPassOnChain}
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-[#050507] transition hover:bg-zinc-200 disabled:opacity-40"
            >
              {claimingOnChain ? 'Confirming on BSC Testnet...' : '2. Claim Pass On-Chain (BSC Testnet)'}
            </button>
          </div>

          {claimStatus && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-4 text-sm ${
                claimStatus.ok
                  ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200'
                  : 'border-rose-400/35 bg-rose-400/10 text-rose-200'
              }`}
            >
              <span>{claimStatus.msg}</span>
              {claimTxHash && (
                <a
                  href={`${DEPLOYED.explorerBaseUrl}/tx/${claimTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono-num text-xs underline"
                >
                  View on BSCScan <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {/* Shareable Holographic Metallic Anonymous Whale Card */}
          {clubProof && (
            <div className="relative overflow-hidden rounded-2xl border border-[#F5C400]/45 bg-gradient-to-br from-[#1B1508] via-[#0B0B0D] to-[#1A1305] p-6 shadow-[0_20px_60px_-20px_rgba(240,185,11,0.45)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#F5C400]/20 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-16 -left-16 h-48 w-48 rounded-full bg-amber-600/20 blur-3xl"
              />

              <div className="relative z-10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono-num text-xs font-semibold tracking-[0.2em] text-[#F5B942]">
                    <JuiceLogo className="h-4 w-4 shrink-0" />
                    JUICE VERIFIED PASS · JUICEBNB.XYZ
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyShareBundle}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 text-xs font-medium text-white hover:bg-white/15"
                  >
                    {copiedBundle ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5" />
                    )}
                    {copiedBundle ? 'Proof JSON Copied' : 'Share Proof JSON'}
                  </button>
                </div>

                <div className="mt-5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {tierTitle}
                </div>
                <div className="mt-1 font-mono-num text-xs text-[#FFE14D]">
                  SELECTIVE DISCLOSURE · PROVEN HOLDINGS ≥ {clubProof.minThreshold.toLocaleString()} PTS
                </div>

                <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 font-mono-num text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-zinc-500">Main Wallet Exposure</div>
                    <div className="mt-0.5 font-semibold text-emerald-300">0% EXPOSED (ZK)</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-zinc-500">Scoped Club Nullifier</div>
                    <div className="mt-0.5 truncate text-zinc-200">
                      {clubProof.nullifierHash.slice(0, 16)}...
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Paste-JSON Independent Judge Verifier */}
        <div className="space-y-5 p-6 lg:col-span-5 lg:p-10">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <SearchCheck className="h-5 w-5 text-[#F5C400]" />
              <h2 className="font-display text-lg font-semibold text-white">
                Third-Party Proof Verifier
              </h2>
            </div>
            {clubProof && (
              <button
                type="button"
                onClick={() => setPastedJson(serializeShareBundle(clubProof))}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#F5C400] hover:underline"
              >
                <Copy className="h-3 w-3" /> Load Card JSON
              </button>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#0D0D10]/85 p-4 backdrop-blur-md">
            <div className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
              Cross-Scope Unlinkability Check
            </div>
            <div className="mt-3 space-y-2 font-mono-num text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <span className="text-zinc-500">Launch Nullifier</span>
                <span className="text-zinc-200">
                  {launchNullifier ? `${launchNullifier.slice(0, 14)}...` : 'Generate in Studio'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <span className="text-zinc-500">Club Nullifier</span>
                <span className="text-[#F5C400]">
                  {clubProof ? `${clubProof.nullifierHash.slice(0, 14)}...` : 'Generate on left'}
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Paste Shareable Proof JSON Bundle (Verifies Locally Against vKey)
            </label>
            <textarea
              rows={7}
              value={pastedJson}
              onChange={(e) => setPastedJson(e.target.value)}
              placeholder='Generate a Whale Card on the left or paste any Juice Groth16 JSON bundle here to verify...'
              className="w-full rounded-xl border border-white/12 bg-[#09090B] p-3 font-mono-num text-[11px] text-zinc-200 outline-none focus:border-[#F5C400]"
            />
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={!pastedJson.trim()}
              onClick={() => handleVerifyPastedBundle(false)}
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#050507] transition hover:bg-zinc-200 disabled:opacity-40"
            >
              <ShieldCheck className="h-4 w-4" />
              Verify Pasted JSON
            </button>
            <button
              type="button"
              disabled={!pastedJson.trim()}
              onClick={() => handleVerifyPastedBundle(true)}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 py-2.5 text-xs font-medium text-zinc-200 transition hover:border-rose-400/40 hover:text-rose-200 disabled:opacity-40"
            >
              Tamper Threshold (+1) &amp; Verify
            </button>
          </div>

          {verifyResult && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border p-4 font-mono-num text-xs leading-relaxed ${
                verifyResult.valid
                  ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200'
                  : verifyResult.tamperDefensePassed
                    ? 'border-[#F5C400]/45 bg-[#F0B90B]/12 text-[#FFE14D]'
                    : 'border-rose-400/35 bg-rose-400/10 text-rose-200'
              }`}
            >
              {verifyResult.valid ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : verifyResult.tamperDefensePassed ? (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#F5C400]" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              )}
              <span>{verifyResult.detail}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
