# Juice (`juicebnb.xyz`) — Official 4-Part Nym Mixnet Routing Report

> **Track:** Nym — Network Privacy for Wallets, Apps and Agents (BNB Chain Privacy Hackathon)  
> **Live Interactive Verifier:** [https://juicebnb.xyz](https://juicebnb.xyz) → **NYM ROUTING** tab (auto-connects, verifies all 4 parts live in-browser, and exports live Markdown `.md` & JSON `.json` evidence bundles).  
> **Transport:** Zero-VPS client-side `@nymproject/mix-fetch@3.1.2` (`smolmix-wasm` Web Worker, 3-hop Sphinx packets → Nym Mainnet IPR exit → HTTPS port 443).

---

## Part 1: Complete Outbound Flows Inventory

| Destination | Transport / Mechanism | Classification | Purpose & Exception Rationale |
|---|---|---|---|
| `https://bsc-testnet-rpc.publicnode.com:443` | `@nymproject/mix-fetch@3.1.2` (3-hop Sphinx → Nym IPR) | **mixnet** | All private BSC Testnet & OpenFour JSON-RPC reads (`eth_chainId`, `eth_blockNumber`, `eth_getBalance`, `eth_getCode`, `eth_call`, `eth_estimateGas`) and private raw tx broadcasts (`eth_sendRawTransaction`) — zero client IP exposed to the RPC provider |
| `https://api.ipify.org` / `https://icanhazip.com` / `https://checkip.amazonaws.com` | `mixFetch` (proof) + direct `fetch` (baseline only) | **mixnet + baseline** | Positive source-IP divergence comparison only (Part 2) |
| `https://validator.nymtech.net:443` | Clearnet HTTPS | **clearnet (mandatory)** | Nym mixnet topology & IPR exit-node discovery bootstrap |
| `wss://<nym-entry-gateway>:9001` | Clearnet WSS (`forceTls: true`) | **clearnet (mandatory)** | Encrypted Sphinx packet transport to Nym entry gateway |
| Same-origin `/api/bsc-chain` & `/api/verify-defense` | Next.js / Cloudflare Worker Route | **server-proxy** | Public launchpad discovery feed & read-only defense probes (allows browser CSP to omit BSC RPC completely) |
| MetaMask EIP-1193 Extension RPC | User Wallet Extension | **wallet-ext (user-controlled)** | Optional interactive wallet signing when user chooses MetaMask instead of local burner raw TX broadcast over Nym |
| `https://fonts.googleapis.com` / `https://fonts.gstatic.com` | Clearnet HTTPS | **static-font** | Public UI font stylesheets (zero wallet or tx metadata) |
| Same-origin `/zk/eligibility.wasm`, `/zk/eligibility_final.zkey` | Same-origin Static CDN | **static (zero-secret)** | Public Circom Groth16 circuit artifacts; all witness proving runs 100% locally in browser WASM |

---

## Part 2: Positive Proof (Source IP Divergence)

- **Mechanism (`web/src/lib/nymMixnet.ts` → `runIpEchoComparison()`):**
  1. Queries an IP echo endpoint directly (`directIp`) and serially through the active 3-hop Nym Sphinx tunnel via `mixFetch` (`mixnetIp`).
  2. Verifies `directIp !== mixnetIp` and displays both IPs + round-trip latencies live on `https://juicebnb.xyz`.
  3. Uses curated high-uptime Nym Mainnet v1.46+ IPR exits with automatic fallback to `smolmix-wasm` auto-discovery and 1-click **Switch Exit IPR** rotation if an exit goes silent (`ExitSilent`).
  4. Serializes all `mixFetch` requests through `enqueueMixTask()` so concurrent probes never contend on `smoltcp` DNS/TLS locks.

---

## Part 3: Anti-Bypass Enforcement & Negative-Control Proof

Juice enforces **two independent fail-closed layers** preventing clearnet RPC leaks:

1. **Platform Layer — Strict Zero-RPC Content Security Policy (`web/next.config.mjs`):**
   ```text
   connect-src 'self' wss: https://validator.nymtech.net https://api.ipify.org https://icanhazip.com https://checkip.amazonaws.com
   ```
   `bsc-testnet-rpc.publicnode.com` and `bsc-testnet.drpc.org` are **intentionally omitted** from `connect-src`. Any direct browser clearnet RPC request is blocked natively by the browser security engine.
2. **Runtime Layer — Eager 4-Vector Fail-Closed Leak Guard (`installLeakGuard()` in `web/src/lib/nymMixnet.ts`):**
   - Installed eagerly at module evaluation before React effects mount.
   - Normalizes trailing-dot FQDNs (`bsc-testnet-rpc.publicnode.com.`) and blocks all 4 browser exfiltration channels to routed BSC RPC hosts:
     1. **`window.fetch`** → rejects with `[Juice LeakGuard] Direct clearnet blocked`
     2. **`XMLHttpRequest.prototype.open`** → throws fail-closed before socket open
     3. **`window.WebSocket`** (`wss://bsc-testnet-rpc.publicnode.com`) → throws fail-closed (closing the `wss:` CSP gap needed for Nym entry gateways!)
     4. **`navigator.sendBeacon`** → returns `false` fail-closed
3. **Live Self-Test & Negative Control (`runMultiVectorLeakSuite()`):**
   - Automatically fires all 4 forbidden clearnet attack vectors on tab open and records `4/4 BLOCKED` in the live Firewall Interception Log (`verified on live https://juicebnb.xyz`).

---

## Part 4: Live BSC Testnet Port-443 Flows & Private Raw TX Broadcast

All routed BSC Testnet requests use **HTTPS Port 443** (`https://bsc-testnet-rpc.publicnode.com`), obeying Nym's public exit policy (port `8545` is rejected by Nym exit nodes).

| Flow | JSON-RPC Method | Transport | Verification Target |
|---|---|---|---|
| **Flow 1 · Verify Network** | `eth_chainId` | `@nymproject/mix-fetch` (3-Hop Sphinx) | Confirms `chainId = 97` (BSC Testnet) |
| **Flow 2 · Sync Head** | `eth_blockNumber` | `@nymproject/mix-fetch` (3-Hop Sphinx) | Live BSC Testnet head block number |
| **Flow 3 · Verify OpenFourCore** | `eth_getCode` | `@nymproject/mix-fetch` (3-Hop Sphinx) | Live OpenFourCore bytecode at `0xd6DAC7815A3B007822E0829bcDB3f193041285Db` |
| **Flow 4 · Local Burner Sign & Dry-Run** | `eth_estimateGas` + `eth_gasPrice` | Browser local EIP-155 sign + `mixFetch` | Builds & signs a fresh ephemeral burner `VeilQuoteToken.claimFaucet()` raw TX locally and estimates gas over Nym |
| **Flow 5 · Private Raw TX Broadcast** | `eth_sendRawTransaction` | `@nymproject/mix-fetch` (3-Hop Sphinx) | Broadcasts any pre-signed BSC Testnet raw TX (`0x...`) straight through Nym IPR with 0% client IP exposure |

### Reproduce & Export Live Evidence
1. Open [https://juicebnb.xyz](https://juicebnb.xyz) and click **NYM MIXNET**.
2. Wait ~10–25s for the automatic 4-Part Audit (`4/4` LeakGuard vectors blocked → Sphinx WASM tunnel connected → Direct vs Exit IP verified → 3 Live BSC Testnet Flows measured).
3. Click **Sign Burner TX Dry-Run** (or paste a pre-signed raw TX and click **Broadcast via Nym**).
4. Click **Export .md** or **Evidence .json** to download your live timestamped routing report.

---

## Part 5: Verified Live `eth_sendRawTransaction` Broadcast & Chrome DevTools Protocol (CDP) 0-Leak Audit

To prove end-to-end transactional network privacy at the browser-engine wire layer (not just in-app self-reporting), we ran our zero-dependency Chromium CDP network auditor ([`web/scripts/nym-cdp-leak-audit.mjs`](../web/scripts/nym-cdp-leak-audit.mjs)) against live **`https://juicebnb.xyz`**, capturing every `Network.requestWillBeSent`, `Network.responseReceived`, `Network.loadingFailed`, and `Network.webSocketCreated` event across both the main page and the `smolmix-wasm` Web Worker while broadcasting a real BSC Testnet transaction through `@nymproject/mix-fetch@3.1.2`.

### Live On-Chain Transaction Broadcasted Through Nym 3-Hop Mixnet
- **BSC Testnet TX Hash:** [`0x2a1634ec37bca90cf98f507141fa895402bac82bf86b6d3910de7acc974270b6`](https://testnet.bscscan.com/tx/0x2a1634ec37bca90cf98f507141fa895402bac82bf86b6d3910de7acc974270b6)
- **Status / Block / Gas:** `SUCCESS` · Block **`#150861988`** · `51,875` gas
- **Method:** `VeilQuoteToken.claimFaucet()` (`0x25FbBa7839fce1eeb5B5AFbf1DC9cf491862234B` — minted `100 vBNB`)
- **Ephemeral Burner:** `0xd958dfb3f95ec728c4732bfc13f68641413a30cd`
- **Route & Latency:** Browser Local EIP-155 Sign → `@nymproject/mix-fetch@3.1.2` (3-Hop Sphinx) → Nym Exit IP **`185.100.86.127`** → `bsc-testnet-rpc.publicnode.com:443` (**`877 ms`** broadcast latency; cold Sphinx setup **`8,665 ms`**)

### Chromium CDP Network Capture Verdict (`docs/nym-cdp-audit-evidence.json`)
| CDP Metric | Observed Value | Status |
|---|---:|---|
| Total HTTP Requests Captured | `34` | Audited |
| **Direct BSC RPC HTTP Requests Succeeded** | **`0`** | **PASS (0 Leaks)** |
| **Direct BSC RPC WebSockets Opened** | **`0`** | **PASS (0 Leaks)** |
| Encrypted Nym Sphinx Gateway WebSockets (`:9001`) | `2` | Expected (`wss://...:9001`) |
| Nym Directory Bootstrap (`validator.nymtech.net`) | `12` | Expected (Mandatory) |
| Part 2 Source IP Divergence (`Direct ≠ 185.100.86.127`) | `true` | **PASS** |
| Part 3 4-Vector Fail-Closed LeakGuard (`fetch/XHR/WS/Beacon`) | `4/4 Blocked Pre-Wire` | **PASS** |
| Part 4 3 Live BSC Testnet Port-443 Flows | `3/3 Passed` | **PASS** |

Full raw machine-readable capture: **[`docs/nym-cdp-audit-evidence.json`](./nym-cdp-audit-evidence.json)**.

### Reproduce Locally in 1 Command
```bash
# Audit live https://juicebnb.xyz with Chrome DevTools Protocol (zero extra npm installs required)
cd web && node scripts/nym-cdp-leak-audit.mjs

# Or broadcast your own pre-signed BSC Testnet raw TX over Nym 3-Hop + capture CDP 0-leak proof:
NYM_RAW_SIGNED_TX=0x... node scripts/nym-cdp-leak-audit.mjs
```
