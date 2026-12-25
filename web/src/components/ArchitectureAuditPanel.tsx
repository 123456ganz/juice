'use client';

import { Layers, ShieldCheck, AlertOctagon, GitCompare, ExternalLink } from 'lucide-react';
import { DEPLOYED } from '@/lib/bscOnChain';

export function ArchitectureAuditPanel() {
  return (
    <div className="w-full">
      {/* Full-Width Header Band */}
      <div className="w-full border-b border-white/[0.08] bg-[#09090B]/70 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-end justify-between gap-6 px-6 py-10 lg:px-14">
          <div>
            <div className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#F5C400]">
              Solidity 0.8.24 · viaIR: true · 26/26 Tests (10 Unit + 16 Live OpenFour Fork) · 6/6 Sourcify Verified
            </div>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Architecture, Threat Model &amp; Transparency
            </h1>
            <p className="mt-2 max-w-3xl text-base text-zinc-400">
              Exact OpenFour 6-slot + PresetValidator module integration, formal threat model matrix,
              6/6 Sourcify source-verified contracts, and formal Nym Routing Report.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="https://github.com/123456ganz/juice/blob/main/docs/NYM_ROUTING_REPORT.md"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-4 py-2.5 font-mono-num text-xs font-semibold text-emerald-300 transition hover:border-emerald-400/70 hover:bg-emerald-500/20"
            >
              Nym Routing Report
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://github.com/123456ganz/juice"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-[#F5C400]/35 bg-[#F0B90B]/10 px-5 py-2.5 font-mono-num text-xs font-semibold text-[#FFE14D] transition hover:border-[#F5C400]/70 hover:bg-[#F0B90B]/20"
            >
              GitHub Repository (MIT)
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>

      {/* Section 1: OpenFour 6-Slot Architecture */}
      <div className="w-full border-b border-white/[0.08]">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-12 lg:px-14">
          <div className="mb-6 flex items-center gap-2.5">
            <Layers className="h-5 w-5 text-[#F5C400]" />
            <h2 className="font-display text-xl font-semibold text-white">
              Native OpenFour 6-Slot Module Architecture
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { slot: 'Slot 0', name: 'Token Module', owner: 'Reused · OpenFour bondingV1', custom: false },
              { slot: 'Slot 1', name: 'Vault Module', owner: 'Reused · OpenFour bondingV1', custom: false },
              { slot: 'Slot 2', name: 'Curve Module', owner: 'Reused · OpenFour bondingV1', custom: false },
              {
                slot: 'Slot 3 · Juice Custom',
                name: 'ZKPrivacyTradeModule.sol',
                owner: 'NEW · Verifies Groth16 + Recipient Binding + Dynamic FeeTier[]',
                custom: true,
              },
              { slot: 'Slot 4', name: 'Migrate Module', owner: 'Reused · OpenFour bondingV1', custom: false },
              {
                slot: 'Slot 5 · Juice Custom',
                name: 'ZKPrivacyCustomData.sol',
                owner: 'NEW · Stores Merkle Root, Nullifier Quotas & Club Passes',
                custom: true,
              },
            ].map((m) => (
              <div
                key={m.slot}
                className={`rounded-xl border p-5 ${
                  m.custom
                    ? 'border-[#F5C400]/45 bg-[#F0B90B]/[0.07]'
                    : 'border-white/[0.08] bg-[#0D0D10]/85 backdrop-blur-md'
                }`}
              >
                <div
                  className={`font-mono-num text-xs font-medium ${
                    m.custom ? 'text-[#FFE14D]' : 'text-zinc-500'
                  }`}
                >
                  {m.slot}
                </div>
                <div className="mt-1.5 font-display text-lg font-semibold text-white">{m.name}</div>
                <div className="mt-1.5 text-sm text-zinc-400">{m.owner}</div>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#0D0D10]/85 backdrop-blur-md p-5 font-mono-num text-xs leading-relaxed text-zinc-300 sm:text-sm">
            <span className="text-white">Browser WASM</span> (Circom Groth16 + Nym mix-fetch)
            <span className="text-zinc-600"> → </span>
            <span className="text-emerald-300">ZKPrivacyPresetValidator.validate()</span>
            <span className="text-zinc-600"> → </span>
            <span className="text-[#F5C400]">OpenFourCore.buy(..., proof)</span>
            <span className="text-zinc-600"> → </span>
            <span className="text-white">ZKPrivacyTradeModule.evaluate()</span>
            <span className="text-zinc-600"> → </span>
            <span className="text-[#FFE14D]">ZKPrivacyCustomData.afterHook()</span>
          </div>

          {DEPLOYED.deployed && (
            <div className="mt-6 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.04] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-xs font-semibold uppercase tracking-widest text-emerald-300">
                    Live Verified Deployments on BSC Testnet (Chain ID 97)
                  </span>
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-emerald-200">
                    6/6 SOURCIFY EXACT_MATCH
                  </span>
                </div>
                <a
                  href={`${DEPLOYED.explorerBaseUrl}/address/${DEPLOYED.contracts.launchHub}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono-num text-xs text-white hover:text-[#FFE14D]"
                >
                  Open BSCScan Testnet <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="grid grid-cols-1 gap-2.5 font-mono-num text-xs sm:grid-cols-2 lg:grid-cols-3">
                {[
                  {
                    label: 'VeilQuoteToken (vBNB)',
                    addr: DEPLOYED.contracts.quoteTokenVBNB,
                    sourcifyAddr: DEPLOYED.contracts.quoteTokenVBNB,
                  },
                  {
                    label: 'Groth16EligibilityVerifier',
                    addr: DEPLOYED.contracts.groth16Verifier,
                    sourcifyAddr: DEPLOYED.contracts.groth16Verifier,
                  },
                  {
                    label: 'Juice LaunchHub (OpenFour Hub)',
                    addr: DEPLOYED.contracts.launchHub,
                    sourcifyAddr: DEPLOYED.contracts.launchHub,
                  },
                  {
                    label: 'Flagship v4STK Token',
                    addr: DEPLOYED.contracts.flagshipToken,
                    sourcifyAddr: DEPLOYED.contracts.flagshipToken,
                  },
                  {
                    label: 'Slot-3 ZKPrivacyTradeModule (Impl)',
                    addr: '0x1320aD2a23F95d63a2754AbE4D39f9abB3f676E9',
                    sourcifyAddr: '0x1320aD2a23F95d63a2754AbE4D39f9abB3f676E9',
                  },
                  {
                    label: 'Slot-5 ZKPrivacyCustomData (Impl)',
                    addr: '0x2D9C54ab192C0A985BFA3736f0Acc3eBdAbD9e08',
                    sourcifyAddr: '0x2D9C54ab192C0A985BFA3736f0Acc3eBdAbD9e08',
                  },
                ].map((c) => (
                  <div
                    key={c.label}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-black/40 px-3 py-2 text-zinc-300"
                  >
                    <a
                      href={`${DEPLOYED.explorerBaseUrl}/address/${c.addr}`}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 truncate transition hover:text-white"
                      title={`View ${c.label} (${c.addr}) on BSCScan Testnet`}
                    >
                      {c.label}
                    </a>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <a
                        href={`https://repo.sourcify.dev/97/${c.sourcifyAddr}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded border border-emerald-400/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                        title={`Inspect Sourcify exact_match source for ${c.sourcifyAddr}`}
                      >
                        Sourcify
                      </a>
                      <a
                        href={`${DEPLOYED.explorerBaseUrl}/address/${c.addr}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#F5C400] hover:underline"
                      >
                        {c.addr ? `${c.addr.slice(0, 6)}..` : '—'}
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Official OpenFour Mainnet (56) & Testnet (97) Fork Verification */}
          <div className="mt-6 rounded-xl border border-[#F5C400]/30 bg-[#F0B90B]/[0.05] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-num text-xs font-semibold uppercase tracking-widest text-[#FFE14D]">
                Live Official OpenFourCore, Registry &amp; PresetValidator Fork Verification (Zero Mocks · 16/16 Passing)
              </span>
              <span className="rounded-full bg-[#F5C400]/15 px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#FFE14D]">
                BSC MAINNET (56): 8/8 · BSC TESTNET (97): 8/8
              </span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
              Juice&apos;s Slot-3 (<code className="font-mono-num text-[#FFE14D]">module.trade.zk_private_launch</code>), Slot-5 (
              <code className="font-mono-num text-[#FFE14D]">module.data.zk_fair_launch</code>), and official{' '}
              <code className="font-mono-num text-emerald-300">IOpenFourPresetValidator</code> (
              <code className="font-mono-num text-emerald-300">ZKPrivacyPresetValidator.sol</code>) are verified end-to-end against live forked{' '}
              <code className="font-mono-num text-white">OpenFourRegistry</code>,{' '}
              <code className="font-mono-num text-white">OpenFourCore</code>,{' '}
              <code className="font-mono-num text-white">OpenFourTools</code>, and{' '}
              <code className="font-mono-num text-white">OpenFourCreateDeployer</code> — registering a live Preset on official{' '}
              <code className="font-mono-num text-zinc-200">Bonding V1</code>, blocking honeypot (&gt;10% fee) &amp; zero-root launches pre-deployment via{' '}
              <code className="font-mono-num text-emerald-300">ZKPrivacyPresetValidator.validate()</code>, launching a real{' '}
              <code className="font-mono-num text-zinc-200">OpenFourToken</code>, executing real BN254 Groth16{' '}
              <code className="font-mono-num text-zinc-200">OpenFourCore.buy(..., proof)</code> with Whale VIP 0.25% fees via live{' '}
              <code className="font-mono-num text-zinc-200">OpenFourFeeRouter</code>, rejecting mempool theft &amp; Sybil bypasses (
              <code className="font-mono-num text-zinc-200">InvalidProofRecipient</code>,{' '}
              <code className="font-mono-num text-zinc-200">NullifierQuotaExceeded</code>,{' '}
              <code className="font-mono-num text-zinc-200">SellLockedDuringPrivateWindow</code>), and transitioning smoothly into Phase 2 public trading.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2.5 font-mono-num text-xs sm:grid-cols-2">
              {[
                {
                  label: 'BSC Mainnet (56) · OpenFourRegistry',
                  addr: '0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94',
                  url: 'https://bscscan.com/address/0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94',
                },
                {
                  label: 'BSC Mainnet (56) · OpenFourCore',
                  addr: '0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3',
                  url: 'https://bscscan.com/address/0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3',
                },
                {
                  label: 'BSC Testnet (97) · OpenFourRegistry',
                  addr: '0xE5014c0616e528B0ABF7CC120A58032c1FbE7060',
                  url: 'https://testnet.bscscan.com/address/0xE5014c0616e528B0ABF7CC120A58032c1FbE7060',
                },
                {
                  label: 'BSC Testnet (97) · OpenFourCore',
                  addr: '0xd6DAC7815A3B007822E0829bcDB3f193041285Db',
                  url: 'https://testnet.bscscan.com/address/0xd6DAC7815A3B007822E0829bcDB3f193041285Db',
                },
              ].map((row) => (
                <a
                  key={row.label}
                  href={row.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-black/40 px-3 py-2 text-zinc-300 transition hover:border-[#F5C400]/55 hover:text-white"
                >
                  <span className="truncate">{row.label}</span>
                  <span className="shrink-0 text-[#FFE14D]">{row.addr.slice(0, 10)}...</span>
                </a>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 font-mono-num text-[11px] text-zinc-400">
              <span>Reproduce locally:</span>
              <code className="rounded bg-black/55 px-2 py-0.5 text-zinc-200">npm run test:fork:bsc</code>
              <code className="rounded bg-black/55 px-2 py-0.5 text-zinc-200">npm run test:fork:bsctest</code>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Threat Model Matrix */}
      <div className="w-full border-b border-white/[0.08]">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-12 lg:px-14">
          <div className="mb-6 flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#F5C400]" />
            <h2 className="font-display text-xl font-semibold text-white">
              Privacy &amp; Threat Model Matrix
            </h2>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0D0D10]/85 backdrop-blur-md">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs uppercase tracking-wider text-zinc-500">
                  <th className="px-6 py-4">Data / Threat</th>
                  <th className="px-6 py-4">Visibility</th>
                  <th className="px-6 py-4">Verification &amp; Mitigation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-zinc-300">
                <tr>
                  <td className="px-6 py-4 font-semibold text-white">Main Holder Wallet</td>
                  <td className="px-6 py-4 font-medium text-[#FFE14D]">100% Private</td>
                  <td className="px-6 py-4 text-zinc-400">
                    Groth16 verifies Poseidon Merkle membership against public{' '}
                    <code className="font-mono-num text-zinc-200">merkleRoot</code>
                  </td>
                </tr>
                <tr>
                  <td className="px-6 py-4 font-semibold text-white">Exact 4STOCK Balance</td>
                  <td className="px-6 py-4 font-medium text-[#FFE14D]">100% Private</td>
                  <td className="px-6 py-4 text-zinc-400">
                    Only claimed tier floor (<code className="font-mono-num text-zinc-200">minThreshold</code>)
                    is revealed via <code className="font-mono-num">GreaterEqThan(64)</code>
                  </td>
                </tr>
                <tr>
                  <td className="px-6 py-4 font-semibold text-white">Mempool Proof Theft</td>
                  <td className="px-6 py-4 text-zinc-300">Proof bytes public</td>
                  <td className="px-6 py-4 text-zinc-400">
                    <code className="font-mono-num text-zinc-200">recipient</code> is bound inside
                    circuit; copycat bots fail <code className="font-mono-num">InvalidProofRecipient</code>
                  </td>
                </tr>
                <tr>
                  <td className="px-6 py-4 font-semibold text-white">Sybil / Multi-Wallet</td>
                  <td className="px-6 py-4 text-zinc-300">Fresh addr public</td>
                  <td className="px-6 py-4 text-zinc-400">
                    Deterministic <code className="font-mono-num text-zinc-200">nullifierHash</code>{' '}
                    caps total BNB per identity across all fresh wallets
                  </td>
                </tr>
                <tr>
                  <td className="px-6 py-4 font-semibold text-white">RPC IP Correlation</td>
                  <td className="px-6 py-4 font-medium text-[#FFE14D]">Shielded (Nym 3-Hop)</td>
                  <td className="px-6 py-4 text-zinc-400">
                    Port-443 RPC routed through <code className="font-mono-num text-zinc-200">mixFetch</code>{' '}
                    + CSP &amp; fail-closed Leak Guard
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Section 3: Prior Work vs New & Limitations */}
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <div className="p-6 lg:p-14">
          <div className="mb-4 flex items-center gap-2.5">
            <GitCompare className="h-5 w-5 text-[#F5C400]" />
            <h2 className="font-display text-xl font-semibold text-white">
              Prior Work vs What Is New &amp; Labels
            </h2>
          </div>
          <ul className="space-y-3.5 text-sm leading-relaxed text-zinc-400">
            <li>
              <strong className="text-white">Prior Work Reused:</strong>{' '}
              <code className="font-mono-num text-xs text-zinc-300">OpenFourTypes</code> /{' '}
              <code className="font-mono-num text-xs text-zinc-300">IOpenFour*</code> interfaces
              (Four.meme), <code className="font-mono-num text-xs">circomlib</code> Poseidon,{' '}
              <code className="font-mono-num text-xs">@nymproject/mix-fetch@3.1.2</code>.
            </li>
            <li>
              <strong className="text-[#F5C400]">100% New Built Here:</strong>{' '}
              <code className="font-mono-num text-xs text-zinc-200">eligibility.circom</code>,{' '}
              <code className="font-mono-num text-xs text-zinc-200">ZKPrivacyPresetValidator.sol</code>,{' '}
              <code className="font-mono-num text-xs text-zinc-200">ZKPrivacyTradeModule.sol</code>,{' '}
              <code className="font-mono-num text-xs text-zinc-200">ZKPrivacyCustomData.sol</code>,
              Anonymous Club Pass verifier, Private Raw TX Nym broadcaster, and Nym 4-Part Routing Report dashboard.
            </li>
            <li>
              <strong className="text-white">Live Components:</strong> Real browser Groth16 WASM
              prover/verifier, 26/26 Hardhat Solidity tests (10 unit/hub + 8 live BSC Mainnet{' '}
              <code className="font-mono-num text-xs">OpenFourCore</code> fork + 8 live BSC Testnet{' '}
              <code className="font-mono-num text-xs">OpenFourCore</code> fork), 6/6 Sourcify{' '}
              <code className="font-mono-num text-xs">exact_match</code> deployed BSC Testnet contracts
              &amp; Nym Mixnet port-443 RPC + <code className="font-mono-num text-xs">eth_sendRawTransaction</code>.
            </li>
            <li>
              <strong className="text-white">Simulated / Synthetic Labels:</strong> Synthetic
              4-holder 4STOCK snapshot (<code className="font-mono-num text-xs">snapshot.json</code>),
              hackathon dev Powers-of-Tau setup, self-mintable{' '}
              <code className="font-mono-num text-xs">vBNB</code> testnet quote token, and local{' '}
              <code className="font-mono-num text-xs">MockOpenFourCoreHarness</code>.
            </li>
          </ul>
        </div>

        <div className="p-6 lg:p-14">
          <div className="mb-4 flex items-center gap-2.5">
            <AlertOctagon className="h-5 w-5 text-rose-400" />
            <h2 className="font-display text-xl font-semibold text-white">
              Known Limitations &amp; Misuse Risks
            </h2>
          </div>
          <ul className="space-y-3.5 text-sm leading-relaxed text-zinc-400">
            <li>
              <strong className="text-white">Fresh Wallet Funding Link:</strong> Funding a fresh
              wallet directly from your main wallet links them on-chain. Mitigation: fund via CEX
              withdrawal, privacy pool, or gasless relayer.
            </li>
            <li>
              <strong className="text-white">Dev Ceremony &amp; Merkle Depth:</strong> Hackathon
              uses a single-party dev ceremony &amp; depth 5 (32 leaves) for instant browser proving.
              Production milestone: Hermez Perpetual Powers of Tau + depth 20 (1M+ holders) + GoPlus
              audit.
            </li>
            <li>
              <strong className="text-white">Misuse Mitigation:</strong> Private access never hides
              launch economics — total raised, allocation caps, merkleRoot, and every trade/holder
              balance remain 100% publicly auditable on-chain.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
