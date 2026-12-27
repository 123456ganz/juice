# Juice (`juicebnb.xyz`) — Private Moves, Public Memes

> **Zero-Knowledge Fair Launch Engine & Nym Mixnet Shield for OpenFour on BNB Smart Chain**
>
> Live App Domain: **[https://juicebnb.xyz](https://juicebnb.xyz)**
>
> Built for the **BNB Chain Privacy Hackathon** targeting two tracks simultaneously:
> 1. **Four.meme — Private Moves, Public Memes** (Native OpenFour Hub `Slot-3` TradeModule & `Slot-5` CustomData modules)
> 2. **Nym — Network Privacy for Wallets, Apps and Agents** (Zero-VPS `@nymproject/mix-fetch@3.1.2` + CSP Anti-Bypass + 4-Part Live Routing Report)

---

## 1. Problem & Why It Matters on BNB Chain

Early memecoin and **4STOCK** launches on BNB Chain currently suffer from **two linked privacy leaks**:

1. **On-Chain Wallet & Position Doxxing:** Whale holders, ecosystem OGs, and autonomous AI agents wanting early access to a Four.meme / OpenFour launch must either expose their main wallet (instantly triggering copy-traders and front-running bots) or split across unverified wallets.
2. **Network-Layer IP Correlation:** Even when a user executes from a fresh burner wallet, standard browser RPC calls (`eth_call`, `eth_sendRawTransaction`) leak the user's IP address, TLS fingerprint, and timing metadata directly to RPC providers — linking fresh wallets straight back to the same user.

**Juice closes both leaks simultaneously — with zero VPS required.**

---

## 2. Architecture & Native OpenFour Integration

Juice plugs natively into **OpenFourCore**'s existing 6-slot modular architecture and `bytes calldata proof` hook without requiring any changes to OpenFour's core bonding curve or vault:

```text
Browser WASM (Circom Groth16 + Nym mix-fetch@3.1.2)
       │
       │  Port-443 Sphinx 3-Hop RPC (Zero VPS, CSP Anti-Bypass)
       ▼
OpenFourCore / VeilFourLaunchHub.buy(token, amount, maxPay, options, proof)
       │
       ├──► Slot 3: ZKPrivacyTradeModule.evaluate(TradeContext)  [view-only, non-reverting]
       │      ├─ Verifies Groth16 proof on-chain (Groth16EligibilityVerifier)
       │      ├─ Checks recipient == msg.sender (stops mempool proof theft)
       │      ├─ Checks nullifierHash cumulative quota cap (stops Sybil multi-wallet bypass)
       │      └─ Computes selective-disclosure FeeTier[] (T1 1.00% / T2 0.60% / T3 0.25%)
       │
       └──► Slot 5: ZKPrivacyCustomData.afterHook(TradeHookContext)
              ├─ Updates cumulative quote volume spent per launch-scoped nullifierHash
              └─ Supports standalone Anonymous Holder Club Pass claims (separate epoch scope)
```

| OpenFour Slot | Module | Status |
|---|---|---|
| **Preset Validator** | **`ZKPrivacyPresetValidator.sol`** | **NEW — Official `IOpenFourPresetValidator` blocking >10% honeypot fees & zero-root launches pre-deployment** |
| **Slot 0 · Token** | `VeilMemeToken` / OpenFour `bondingV1` | Standard ERC-20 compatible |
| **Slot 1 · Vault** | OpenFour `bondingV1` Vault | Reused |
| **Slot 2 · Curve** | OpenFour `bondingV1` Curve | Reused |
| **Slot 3 · Trade** | **`ZKPrivacyTradeModule.sol`** | **NEW — Groth16 + Recipient Binding + Dynamic ZK `FeeTier[]`** |
| **Slot 4 · Migrate** | OpenFour `bondingV1` Migrate | Reused |
| **Slot 5 · CustomData** | **`ZKPrivacyCustomData.sol`** | **NEW — Merkle Root, Nullifier Quotas & Anonymous Club Pass** |

---

## 3. Privacy Model & Threat Matrix (What Stays Private, Who Sees What, How Anyone Verifies)

| Information / Threat | Stays Private | Publicly Visible On-Chain | How Anyone Independently Verifies |
|---|---|---|---|
| **Main Holder Wallet** | **100% Private** (never leaves browser WASM) | Never written on-chain | On-chain `Groth16EligibilityVerifier` checks Poseidon Merkle membership against public `merkleRoot` |
| **Exact 4STOCK / Memecoin Balance** | **100% Private** | Only claimed tier floor (`minThreshold`: `100`, `1,000`, or `10,000`) | Circuit enforces `GreaterEqThan(64)(holdingBalance, minThreshold)` inside R1CS (`1,782` constraints) |
| **Mempool Proof Theft / Front-Running** | Secret witness & Merkle path | `bytes calldata proof` in mempool | Public signal `recipient` is bound in circuit; copycat bots fail `InvalidProofRecipient()` in `evaluate()` |
| **Sybil / Multi-Wallet Cap Bypass** | Identity secret (`identitySecret`) | Launch-scoped `nullifierHash = Poseidon(identitySecret, launchScope)` | `ZKPrivacyCustomData` tracks cumulative spent quota per `nullifierHash`; exceeding cap returns `NullifierQuotaExceeded()` |
| **Cross-App / Club Correlation** | Link between launch buy & club pass | Separate `clubNullifier = Poseidon(identitySecret, clubEpoch)` | Different scopes produce unlinkable Poseidon nullifiers; third-party JSON verifier checks any proof card locally |
| **Client IP & RPC Timing Metadata** | **Shielded via Nym 3-Hop Mixnet** | Only Nym Exit Gateway IP reaches port-443 RPC | Browser CSP (`connect-src` omits RPC host) + fail-closed `installLeakGuard()` + live 4-Part Nym Routing Report |
| **Launch Fairness & Economics** | N/A (deliberately transparent) | Total raised, `remainingForSale`, `merkleRoot`, tier caps & fees, all trade/holder balances | Directly queryable on BSCScan Testnet (`VeilFourLaunchHub`, `ZKPrivacyCustomData`, `TradingView` live OHLC terminal) |

---

## 4. Live Verified Deployments & Official OpenFour Fork Proof (BSC Mainnet `56` & Testnet `97`)

### 4.1 Live Official OpenFourCore, Registry & PresetValidator Fork Verification (`16/16` Passing, Zero Mocks)

Juice's custom Slot-3 (`ZKPrivacyTradeModule`, tag `module.trade.zk_private_launch`), Slot-5 (`ZKPrivacyCustomData`, tag `module.data.zk_fair_launch`), and official `IOpenFourPresetValidator` (`ZKPrivacyPresetValidator.sol`) modules are verified end-to-end against **real forked official OpenFour production contracts** on both **BSC Mainnet (`56`)** and **BSC Testnet (`97`)** in [`contracts/test/openfour.fork.test.js`](./contracts/test/openfour.fork.test.js):

| Chain | Official `OpenFourRegistry` | Official `OpenFourCore` | Fork Result |
|---|---|---|---|
| **BSC Mainnet (`56`)** | [`0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94`](https://bscscan.com/address/0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94) | [`0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3`](https://bscscan.com/address/0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3) | **8 / 8 PASS** |
| **BSC Testnet (`97`)** | [`0xE5014c0616e528B0ABF7CC120A58032c1FbE7060`](https://testnet.bscscan.com/address/0xE5014c0616e528B0ABF7CC120A58032c1FbE7060) | [`0xd6DAC7815A3B007822E0829bcDB3f193041285Db`](https://testnet.bscscan.com/address/0xd6DAC7815A3B007822E0829bcDB3f193041285Db) | **8 / 8 PASS** |

Each 8-test fork run exercises the complete zero-mock OpenFour lifecycle:
1. Registers `ZKPrivacyTradeModule` (Slot-3) & `ZKPrivacyCustomData` (Slot-5) via live `OpenFourRegistry.upsertModule()`, verifies canonical `tagOf(tagId)` indexing, binds `ZKPrivacyPresetValidator` (`IOpenFourPresetValidator`) onto a live Preset combining official `Bonding V1` Token/Vault/Curve/Migrate slots, and queries live `OpenFourTools.getPresetEncodeSchemas()`.
2. Launches a real `OpenFourToken` (`1B` maxSupply / `800M` sale / `10 WBNB` raise) via live `OpenFourCore.createToken()` wired to live BeaconProxy Slot-3 & Slot-5 instances.
3. Executes real BN254 Groth16 `OpenFourTools.estimateBuy()` + `OpenFourCore.buy(..., proof)` with exact Whale VIP `0.25%` (`25 bps`) fee disbursed by live `OpenFourFeeRouter` and `afterHook()` nullifier quota recording.
4. Blocks mempool proof theft (`InvalidProofRecipient`) and empty proofs (`ProofRequired`) on live `OpenFourCore` (`CoreErrTradeRejected`).
5. Blocks multi-wallet Sybil cap bypass (`NullifierQuotaExceeded`) across two fresh wallets sharing the same identity nullifier.
6. Enforces Private Window sell lock (`SellLockedDuringPrivateWindow`), then transitions seamlessly into Phase 2 open public `OpenFourCore.buy()` & `OpenFourCore.sell()`.
7. Claims an Anonymous Token-Gated Club Pass on the live BeaconProxy `ZKPrivacyCustomData` and rejects double-claims (`ClubPassAlreadyClaimed`).
8. Blocks malicious honeypot (`>10%` fee) & zero-root launches **pre-deployment** via live `ZKPrivacyPresetValidator.validate()` (`ValidatorFeeTooHigh`) inside `OpenFourCore.createToken()`.

### 4.2 Live Verified Deployments on BNB Smart Chain Testnet (Chain ID `97`) — `6/6` Sourcify `exact_match`

Every core contract below is deployed live on BSC Testnet AND independently source-verified (`exact_match`) on **Sourcify** (using self-mintable `VeilQuoteToken (vBNB)` with public `claimFaucet()` so judges and users can test freely without scarce tBNB faucet limits):

| Contract | BSC Testnet Address | Sourcify (`exact_match`) | BSCScan Testnet |
|---|---|---|---|
| **VeilQuoteToken (`vBNB` Faucet Quote Token)** | `0x25FbBa7839fce1eeb5B5AFbf1DC9cf491862234B` | [Sourcify Verified](https://repo.sourcify.dev/97/0x25FbBa7839fce1eeb5B5AFbf1DC9cf491862234B) | [View Contract](https://testnet.bscscan.com/address/0x25FbBa7839fce1eeb5B5AFbf1DC9cf491862234B) |
| **Groth16EligibilityVerifier (BN254 Pairing)** | `0xF6237eEd02f234cb2Fcf1aF410cC75096940f048` | [Sourcify Verified](https://repo.sourcify.dev/97/0xF6237eEd02f234cb2Fcf1aF410cC75096940f048) | [View Contract](https://testnet.bscscan.com/address/0xF6237eEd02f234cb2Fcf1aF410cC75096940f048) |
| **Juice LaunchHub (`VeilFourLaunchHub`, EIP-1167)** | `0xf007fC31b811D81822084432a29729B11FAE7391` | [Sourcify Verified](https://repo.sourcify.dev/97/0xf007fC31b811D81822084432a29729B11FAE7391) | [View Contract](https://testnet.bscscan.com/address/0xf007fC31b811D81822084432a29729B11FAE7391) |
| **Flagship Launch Token (`v4STK`)** | `0x5F4Ea3ce56C6e8a23b4D356f2cfcec285C844138` | [Sourcify Verified](https://repo.sourcify.dev/97/0x5F4Ea3ce56C6e8a23b4D356f2cfcec285C844138) | [View Contract](https://testnet.bscscan.com/address/0x5F4Ea3ce56C6e8a23b4D356f2cfcec285C844138) |
| **Slot-3 `ZKPrivacyTradeModule` (Impl)** | `0x1320aD2a23F95d63a2754AbE4D39f9abB3f676E9` | [Sourcify Verified](https://repo.sourcify.dev/97/0x1320aD2a23F95d63a2754AbE4D39f9abB3f676E9) | [View Contract](https://testnet.bscscan.com/address/0x1320aD2a23F95d63a2754AbE4D39f9abB3f676E9) |
| **Slot-5 `ZKPrivacyCustomData` (Impl)** | `0x2D9C54ab192C0A985BFA3736f0Acc3eBdAbD9e08` | [Sourcify Verified](https://repo.sourcify.dev/97/0x2D9C54ab192C0A985BFA3736f0Acc3eBdAbD9e08) | [View Contract](https://testnet.bscscan.com/address/0x2D9C54ab192C0A985BFA3736f0Acc3eBdAbD9e08) |

> Flagship Launch Clones (`v4STK`): Slot-3 TradeModule Clone [`0x6Ea3b3D4...8438c45a`](https://testnet.bscscan.com/address/0x6Ea3b3D4Af0D6070Bc9b6b965C2C51Ec8438c45a) · Slot-5 CustomData Clone [`0xAf824477...34E4e106`](https://testnet.bscscan.com/address/0xAf824477a9cC447a6BA2610DE2F24a1734E4e106)

### 4.3 Formal Nym Mixnet 4-Part Routing Report, Live Raw TX Broadcast & CDP 0-Leak Capture

Full network-layer privacy evidence (Part 1 Outbound Inventory, Part 2 Positive Source-IP Proof, Part 3 Strict CSP + 4-Vector Fail-Closed LeakGuard, Part 4 Live Port-443 BSC Testnet Flows, and **Part 5 Live `eth_sendRawTransaction` Broadcast + Chromium CDP 0-Leak Wire Audit**) is documented in **[`docs/NYM_ROUTING_REPORT.md`](./docs/NYM_ROUTING_REPORT.md)** and exportable live as Markdown (`.md`) or machine-readable JSON (`juice-nym-routing-evidence.json`) inside the **NYM MIXNET** tab at [https://juicebnb.xyz](https://juicebnb.xyz).

- **Verified Live BSC Testnet TX Broadcasted via Nym 3-Hop (`eth_sendRawTransaction`):** [`0x2a1634ec...74270b6`](https://testnet.bscscan.com/tx/0x2a1634ec37bca90cf98f507141fa895402bac82bf86b6d3910de7acc974270b6) (Block `#150861988`, `51,875` gas, `877 ms` via Nym Exit `185.100.86.127`, `VeilQuoteToken.claimFaucet()` from ephemeral burner `0xd958...30cd`).
- **Chromium DevTools Protocol (CDP) Wire-Layer Capture ([`docs/nym-cdp-audit-evidence.json`](./docs/nym-cdp-audit-evidence.json)):** **`0 / 34`** direct clearnet BSC RPC HTTP requests & **`0`** direct BSC WebSockets across the entire session (reproducible locally via `cd web && node scripts/nym-cdp-leak-audit.mjs`).

### Verified Live Groth16 On-Chain Transactions
- **Create Private Launch (`v4STK`):** [`0x0a21a497...a9155d0562af`](https://testnet.bscscan.com/tx/0x0a21a4973cd8c93324951779906357061df008ff860182ea5d46a9155d0562af)
- **ZK Buy #1 — Whale Tier 3 (`500 v4STK`, `0.25%` fee):** [`0x8a6fb6a0...b6e38c2099b7`](https://testnet.bscscan.com/tx/0x8a6fb6a0bb2e51a883c66b213f730683199427ff206de469eb86f165f96ee6b3)
- **ZK Buy #2 — Silver Tier 2 (`300 v4STK`, `0.60%` fee):** [`0x1b1b397d...7eb8dd354a73`](https://testnet.bscscan.com/tx/0x1b1b397d03dbb145796b734456a87be025b7d0927325ac6a3d7eb8dd354a732c)
- **ZK Buy #3 — Bronze Tier 1 (`200 v4STK`, `1.00%` fee):** [`0x0b9e4e1c...6da21108899b`](https://testnet.bscscan.com/tx/0x0b9e4e1c27640eb2da6495c48da2ccaa1ad0be7d087ae05756da21108899b32c)
- **ZK Buy #4 — Whale Tier 3 (`450 v4STK`, `0.25%` fee):** [`0x1aa765b4...90b0b2776061`](https://testnet.bscscan.com/tx/0x1aa765b4e91c99cc5bcf072c62cf47597fe2b7f7dbe7851790b0b277606167fc)
- **ZK Buy #5 — Agent Tier 2 (`600 v4STK`, `0.60%` fee):** [`0x493d697e...64ca8e732f23`](https://testnet.bscscan.com/tx/0x493d697e709b5bfca2cee6ccf048d1e732460e18b7bb3ff0e64ca8e732f23949)
- **Anonymous Holder Club Pass Claim (Epoch `20261215`):** [`0xa0c13cb4...7b6e38c2099b`](https://testnet.bscscan.com/tx/0xa0c13cb410692b0aa2f7c59d204d5536bc34406cd7efc1aa7b6e38c2099b7bc1)

---

## 5. Repository Structure & Reproducible Quick Start

```text
juice/
├── circuits/    # Circom 2.1.6 Groth16 circuit (5-level Poseidon Merkle + GreaterEqThan(64) + recipient binding)
├── contracts/   # Hardhat (solc 0.8.24, viaIR: true) OpenFour Slot-3/Slot-5 + PresetValidator, Hub, vBNB & 26/26 tests (10 unit + 16 live Mainnet/Testnet OpenFour fork)
├── docs/        # Formal 4-Part Nym Mixnet Routing Report (docs/NYM_ROUTING_REPORT.md)
└── web/         # Next.js 15 + Three.js WebGL + TradingView Lightweight Charts + browser snarkjs WASM + Nym mix-fetch
```

### Run Locally (100% Reproducible)
```bash
# 1. (Optional) Recompile Circom circuit & export verifier + browser artifacts
cd circuits && npm install && node scripts/export-artifacts.mjs

# 2. Compile Solidity contracts & run all 10/10 unit tests + 16/16 live OpenFour Mainnet & Testnet fork tests
cd ../contracts && npm install && npm test
npm run test:fork:bsc       # 8/8 live BSC Mainnet (56) OpenFourRegistry + OpenFourCore + PresetValidator fork tests
npm run test:fork:bsctest   # 8/8 live BSC Testnet (97) OpenFourRegistry + OpenFourCore + PresetValidator fork tests

# 3. Run the web application (Zero VPS — reads live BSC Testnet via /api/bsc-chain & browser Nym mix-fetch)
cd ../web && npm install && npm run dev
```

### Deploy Free to Vercel (Zero VPS)
1. Import this GitHub repository in [Vercel](https://vercel.com/new).
2. Set **Root Directory** to `web`.
3. Click **Deploy** (zero environment variables required — Groth16 WASM artifacts, Nym CSP headers, and BSC Testnet contract addresses are bundled cleanly).

---

## 6. Transparency: Prior Work, Live vs Simulated, Limitations & Roadmap

### Prior Work vs What Is New
- **Prior Work Reused (Attributed):** `OpenFourTypes` & `IOpenFour*` interfaces (`four-meme-community/openfour-docs`), `circomlib` Poseidon & `GreaterEqThan` templates, `snarkjs`, OpenZeppelin `Clones` & `ERC20`, TradingView `lightweight-charts`, and `@nymproject/mix-fetch@3.1.2`.
- **100% New Built for This Hackathon:** `eligibility.circom`, `ZKPrivacyPresetValidator.sol` (`IOpenFourPresetValidator`), `ZKPrivacyTradeModule.sol` (non-reverting Slot-3 `evaluate()`), `ZKPrivacyCustomData.sol` (Slot-5 `afterHook()` + Anonymous Club Pass), `VeilFourLaunchHub.sol` + `VeilQuoteToken.sol`, real-time BSC Testnet `/api/bsc-chain` TradingView OHLC terminal, Anonymous Whale Card + third-party JSON verifier, Private Raw TX Nym broadcaster, and the 4-Part Nym Routing Report with fail-closed Leak Guard.

### Explicit Live vs Simulated / Synthetic Labels
- **Live Components:** Deployed BSC Testnet smart contracts (`6/6` Sourcify `exact_match`) & 5+ verified on-chain Groth16 transactions; real in-browser Groth16 WASM proving & verification; live TradingView Lightweight Charts OHLCV + `balanceOf()` Holders + BSCScan Trades synced directly from BSC Testnet (`0%` mock listings); 26/26 Hardhat tests (10 unit/hub + 8 live BSC Mainnet `OpenFourCore` fork + 8 live BSC Testnet `OpenFourCore` fork); real `@nymproject/mix-fetch@3.1.2` port-443 RPC & `eth_sendRawTransaction` routing over Nym Mixnet.
- **Simulated / Synthetic Components:** 4-holder synthetic `4STOCK` Merkle snapshot fixture (`snapshot.json`) representing eligibility tiers without requiring mainnet purchases; single-party dev Powers-of-Tau setup (`pot13`); local `MockOpenFourCoreHarness` used alongside `VeilFourLaunchHub` in unit tests.

### Known Limitations & Misuse Risks
- **Fresh Wallet Gas Funding Link:** Funding a fresh buyer wallet directly from a user's main wallet links both addresses on-chain. *Mitigation:* fund fresh wallets via CEX withdrawal, shielded bridge, or gasless relayer (planned next milestone).
- **Dev Ceremony & Merkle Depth:** Hackathon uses a single-party dev ceremony and depth-5 tree (32 leaves) for sub-second browser proving. *Production milestone:* multi-party Hermez Perpetual Powers of Tau + depth-20 tree (1M+ holders).
- **Misuse Prevention:** Juice hides **who** qualifies, never **how much** is raised or what rules apply — `merkleRoot`, per-identity caps, supply, and every trade volume remain 100% publicly auditable on-chain.

### Next Milestones
1. Register `ZKPrivacyTradeModule` & `ZKPrivacyCustomData` directly into official **OpenFour Hub** factory presets + undergo **GoPlus** security audit.
2. Add EIP-4337 / paymaster gasless relaying so fresh buyer wallets never need prior tBNB/BNB gas funding.
3. Index live BNB Chain `4STOCK` / Four.meme holder snapshots automatically via decentralized Merkle oracle updates (depth 20).

---

## License

Released under the [MIT License](./LICENSE).
