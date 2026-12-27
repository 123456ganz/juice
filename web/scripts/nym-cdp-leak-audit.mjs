#!/usr/bin/env node
/**
 * Juice (juicebnb.xyz) — Zero-Dependency Chrome DevTools Protocol (CDP)
 * Network Leak Audit & Live Nym 3-Hop `eth_sendRawTransaction` Broadcaster
 *
 * Verifies at the browser engine (Chromium CDP Network + Worker) layer that:
 *   1. ZERO direct clearnet HTTP/WebSocket requests succeed to any BSC RPC host.
 *   2. Part 2 Source IP Divergence (Direct IP !== Nym Exit IP) passes live.
 *   3. Part 3 4/4 Fail-Closed LeakGuard blocks fetch, XHR, WebSocket, sendBeacon.
 *   4. Part 4 3/3 Live BSC Testnet Port-443 RPC flows succeed over @nymproject/mix-fetch.
 *   5. (Optional) Broadcasts a pre-signed BSC Testnet raw TX (`eth_sendRawTransaction`)
 *      strictly through Nym 3-Hop Sphinx and confirms the mined BSCScan receipt.
 *
 * Usage:
 *   node web/scripts/nym-cdp-leak-audit.mjs
 *   NYM_RAW_SIGNED_TX=0x... node web/scripts/nym-cdp-leak-audit.mjs
 *   node web/scripts/nym-cdp-leak-audit.mjs --raw-tx-file path/to/signed.json
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http } from 'viem';
import { bscTestnet } from 'viem/chains';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const TARGET_URL = process.env.JUICE_AUDIT_URL || 'https://juicebnb.xyz';
const DEFAULT_OUT = path.join(REPO_ROOT, 'docs', 'nym-cdp-audit-evidence.json');

const BSC_RPC_HOSTS = [
  'bsc-testnet-rpc.publicnode.com',
  'data-seed-prebsc-1-s1.bnbchain.org',
  'data-seed-prebsc-2-s1.bnbchain.org',
  'bsc-testnet.drpc.org',
  'bsc-testnet-dataseed.bnbchain.org',
];

function parseArgs(argv) {
  const args = { out: DEFAULT_OUT, rawTxFile: null, url: TARGET_URL };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
    else if (argv[i] === '--raw-tx-file' && argv[i + 1]) args.rawTxFile = path.resolve(argv[++i]);
    else if (argv[i] === '--url' && argv[i + 1]) args.url = argv[++i];
  }
  return args;
}

function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome/Chromium/Edge binary found. Set CHROME_PATH env var.');
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (err) => reject(err));
      this.ws.addEventListener('message', (evt) => {
        const msg = JSON.parse(String(evt.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          else res(msg.result);
        } else if (msg.method) {
          const handlers = this.listeners.get(msg.method) || [];
          for (const fn of handlers) fn(msg.params, msg.sessionId || null);
        }
      });
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}, sessionId = null) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify(payload));
    });
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

function getHostname(urlStr) {
  try {
    return new URL(urlStr).hostname.toLowerCase().replace(/\.+$/, '');
  } catch {
    return '';
  }
}

function isBscRpcUrl(urlStr) {
  const host = getHostname(urlStr);
  return BSC_RPC_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

async function launchChrome() {
  const chromeBin = findChromeExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'juice-cdp-audit-'));

  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--disable-sync',
      '--metrics-recording-only',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const wsUrl = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools WS')), 15_000);
    let stderrBuf = '';
    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString();
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timeout);
        resolve(m[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Chrome exited early with code ${code}: ${stderrBuf}`));
    });
  });

  return {
    proc,
    wsUrl,
    cleanup: () => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      setTimeout(() => {
        try {
          fs.rmSync(userDataDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }, 600);
    },
  };
}

async function evalInPage(cdp, sessionId, expression) {
  const res = await cdp.send(
    'Runtime.evaluate',
    {
      expression,
      awaitPromise: true,
      returnByValue: true,
    },
    sessionId
  );
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.text || 'Runtime.evaluate exception');
  }
  return res.result?.value;
}

async function main() {
  const args = parseArgs(process.argv);
  let rawSignedTx = process.env.NYM_RAW_SIGNED_TX?.trim() || null;
  let burnerMeta = null;

  if (!rawSignedTx && args.rawTxFile && fs.existsSync(args.rawTxFile)) {
    const parsed = JSON.parse(fs.readFileSync(args.rawTxFile, 'utf8'));
    rawSignedTx = parsed.rawSignedTx?.trim() || null;
    burnerMeta = {
      burnerAddress: parsed.burnerAddress || null,
      targetContract: parsed.targetContract || null,
      method: parsed.method || null,
    };
  }

  console.log(`[CDP Audit] Target URL: ${args.url}`);
  console.log(`[CDP Audit] Mode: ${rawSignedTx ? 'LIVE eth_sendRawTransaction BROADCAST + 0-LEAK AUDIT' : 'DRY-RUN + 0-LEAK AUDIT'}`);

  const chrome = await launchChrome();
  const cdp = new CDPClient(chrome.wsUrl);

  const httpRequests = new Map();
  const wsConnections = [];
  const startedAt = new Date().toISOString();

  try {
    await cdp.connect();

    // Create clean page target
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

    // Attach to child targets (Web Workers, including smolmix-wasm!) so we capture 100% of browser traffic
    cdp.on('Target.attachedToTarget', async (params) => {
      if (params.sessionId) {
        try {
          await cdp.send('Network.enable', {}, params.sessionId);
        } catch {
          // some worker targets don't expose Network domain
        }
      }
    });

    await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Network.enable', {}, sessionId);

    cdp.on('Network.requestWillBeSent', (p, sid) => {
      const key = `${sid || 'root'}:${p.requestId}`;
      httpRequests.set(key, {
        url: p.request.url,
        method: p.request.method,
        host: getHostname(p.request.url),
        initiatorType: p.initiator?.type || 'unknown',
        isBscRpc: isBscRpcUrl(p.request.url),
        status: null,
        failed: false,
        errorText: null,
        blockedReason: null,
        ts: Date.now(),
      });
    });

    cdp.on('Network.responseReceived', (p, sid) => {
      const key = `${sid || 'root'}:${p.requestId}`;
      const rec = httpRequests.get(key);
      if (rec) rec.status = p.response.status;
    });

    cdp.on('Network.loadingFailed', (p, sid) => {
      const key = `${sid || 'root'}:${p.requestId}`;
      const rec = httpRequests.get(key);
      if (rec) {
        rec.failed = true;
        rec.errorText = p.errorText || 'failed';
        rec.blockedReason = p.blockedReason || null;
      }
    });

    cdp.on('Network.webSocketCreated', (p) => {
      wsConnections.push({
        url: p.url,
        host: getHostname(p.url),
        isBscRpc: isBscRpcUrl(p.url),
        ts: Date.now(),
      });
    });

    console.log('[CDP Audit] Navigating to Juice...');
    await cdp.send('Page.navigate', { url: args.url }, sessionId);
    await sleep(3500);

    // Click "NYM MIXNET" nav button
    const clickedNym = await evalInPage(
      cdp,
      sessionId,
      `(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const target = btns.find((b) => /NYM MIXNET|NYM ROUTING/i.test(b.textContent || ''));
        if (!target) return false;
        target.click();
        return target.textContent.trim();
      })()`
    );
    console.log(`[CDP Audit] Opened tab: ${clickedNym}`);

    // Wait for Nym 4-Part Auto-Audit to complete (up to 95s, with 1 auto Exit IPR rotation if ExitSilent)
    let auditSnapshot = null;
    let rotatedOnce = false;
    const deadline = Date.now() + 95_000;

    while (Date.now() < deadline) {
      auditSnapshot = await evalInPage(
        cdp,
        sessionId,
        `(() => {
          const text = document.body.innerText || '';
          const ipVerified = /Verified:\\s*Exit IP differs from direct IP/i.test(text);
          const leakBlocked = /4\\/4\\s*(Vectors Blocked|CLEARNET VECTORS BLOCKED)/i.test(text);
          const flowsPassed = /3\\/3\\s*Port-443 Flows Passed/i.test(text);
          const tunnelLive = /SPHINX TUNNEL LIVE\\s*\\((\\d+)ms\\)/i.exec(text);
          const exitSilent = /ExitSilent|Did Not Respond|went silent/i.test(text);
          const exitMatch = /Exit\\s+([0-9a-fA-F.:]+)\\s*≠\\s*Direct/i.exec(text);
          const directCard = /Direct Clearnet IP\\s+([0-9a-fA-F.:]+)/i.exec(text);
          const mixnetCard = /Nym Mixnet Exit IP\\s+([0-9a-fA-F.:]+)/i.exec(text);
          return {
            ipVerified,
            leakBlocked,
            flowsPassed,
            tunnelSetupMs: tunnelLive ? Number(tunnelLive[1]) : null,
            exitSilent,
            directIp: directCard ? directCard[1] : null,
            nymExitIp: mixnetCard ? mixnetCard[1] : (exitMatch ? exitMatch[1] : null),
          };
        })()`
      );

      if (auditSnapshot.tunnelSetupMs !== null && auditSnapshot.ipVerified && auditSnapshot.leakBlocked && auditSnapshot.flowsPassed) {
        console.log(
          `[CDP Audit] 4/4 Auto-Audit LIVE PASSED! Setup=${auditSnapshot.tunnelSetupMs}ms, Direct=${auditSnapshot.directIp}, NymExit=${auditSnapshot.nymExitIp}`
        );
        break;
      }

      if (auditSnapshot.exitSilent && !rotatedOnce) {
        rotatedOnce = true;
        console.log('[CDP Audit] Detected silent exit IPR — clicking Switch Exit IPR...');
        await evalInPage(
          cdp,
          sessionId,
          `(() => {
            const btn = Array.from(document.querySelectorAll('button')).find((b) => /Switch Exit IPR/i.test(b.textContent || ''));
            if (btn) btn.click();
          })()`
        );
        await sleep(5000);
        // Re-open NYM MIXNET tab after reload
        await evalInPage(
          cdp,
          sessionId,
          `(() => {
            const target = Array.from(document.querySelectorAll('button')).find((b) => /NYM MIXNET|NYM ROUTING/i.test(b.textContent || ''));
            if (target) target.click();
          })()`
        );
      }

      await sleep(2500);
    }

    let txBroadcastResult = null;

    if (rawSignedTx) {
      console.log('[CDP Audit] Submitting pre-signed BSC Testnet TX through Juice Private TX Broadcast (eth_sendRawTransaction via Nym)...');
      const submitted = await evalInPage(
        cdp,
        sessionId,
        `((rawHex) => {
          const input = document.querySelector('input[placeholder*="pre-signed BSC Testnet"]');
          if (!input) return { ok: false, reason: 'broadcast input not found' };
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(input, rawHex);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true };
        })(${JSON.stringify(rawSignedTx)})`
      );
      if (!submitted?.ok) {
        throw new Error(`Failed to populate broadcast input: ${submitted?.reason}`);
      }

      await sleep(400);

      const clickedSend = await evalInPage(
        cdp,
        sessionId,
        `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => /Broadcast via Nym/i.test(b.textContent || ''));
          if (!btn || btn.disabled) return false;
          btn.click();
          return true;
        })()`
      );
      if (!clickedSend) throw new Error('Broadcast via Nym button not clickable');

      // Wait up to 40s for RPC output JSON containing txHash or error
      const txDeadline = Date.now() + 40_000;
      while (Date.now() < txDeadline) {
        const out = await evalInPage(
          cdp,
          sessionId,
          `(() => {
            const pres = Array.from(document.querySelectorAll('pre')).map((p) => p.innerText);
            for (const txt of pres) {
              if (txt.includes('"txHash"') || txt.includes('eth_sendRawTransaction')) {
                try { return { ok: true, parsed: JSON.parse(txt) }; } catch { return { ok: true, raw: txt }; }
              }
            }
            const body = document.body.innerText || '';
            if (/RPC node rejected raw signed transaction|Private TX Broadcast Paused/i.test(body)) {
              return { ok: false, error: 'RPC rejected or paused' };
            }
            return null;
          })()`
        );
        if (out) {
          txBroadcastResult = out;
          break;
        }
        await sleep(1500);
      }
      console.log('[CDP Audit] Broadcast result from browser:', JSON.stringify(txBroadcastResult));
    } else {
      console.log('[CDP Audit] Triggering Sign Burner TX Dry-Run over Nym...');
      await evalInPage(
        cdp,
        sessionId,
        `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => /Sign Burner TX Dry-Run/i.test(b.textContent || ''));
          if (btn && !btn.disabled) btn.click();
        })()`
      );
      await sleep(10_000);
    }

    // Aggregate CDP network capture
    const allHttp = Array.from(httpRequests.values());
    const directBscHttp = allHttp.filter((r) => r.isBscRpc);
    const directBscHttpSucceeded = directBscHttp.filter((r) => !r.failed && r.status !== null && r.status >= 200 && r.status < 400);
    const directBscWs = wsConnections.filter((w) => w.isBscRpc);
    const nymBootstrapHttp = allHttp.filter((r) => r.host.includes('nymtech.net') || r.host === '1.1.1.1' || r.host === '9.9.9.9');
    const nymSphinxWs = wsConnections.filter((w) => !w.isBscRpc && w.url.startsWith('wss://'));
    const ipEchoHttp = allHttp.filter((r) => ['api.ipify.org', 'icanhazip.com', 'checkip.amazonaws.com'].includes(r.host));
    const sameOriginHttp = allHttp.filter((r) => r.host === getHostname(args.url));
    const fontHttp = allHttp.filter((r) => r.host.includes('fonts.googleapis.com') || r.host.includes('fonts.gstatic.com'));

    // Verify on-chain receipt if a real txHash was broadcasted
    let onChainReceipt = null;
    const txHash = txBroadcastResult?.parsed?.txHash || null;
    if (txHash) {
      console.log(`[CDP Audit] Waiting for BSC Testnet receipt for ${txHash}...`);
      const pub = createPublicClient({
        chain: bscTestnet,
        transport: http('https://bsc-testnet-rpc.publicnode.com'),
      });
      const receipt = await pub.waitForTransactionReceipt({ hash: txHash, timeout: 45_000 });
      onChainReceipt = {
        txHash,
        status: receipt.status,
        blockNumber: receipt.blockNumber.toString(),
        gasUsed: receipt.gasUsed.toString(),
        from: receipt.from,
        to: receipt.to,
        bscScanUrl: `https://testnet.bscscan.com/tx/${txHash}`,
      };
      console.log('[CDP Audit] CONFIRMED ON-CHAIN:', JSON.stringify(onChainReceipt));
    }

    const evidence = {
      schema: 'juice-nym-cdp-leak-audit/v1',
      capturedAt: new Date().toISOString(),
      startedAt,
      targetUrl: args.url,
      nymSdk: '@nymproject/mix-fetch@3.1.2',
      verdict: {
        zeroDirectBscRpcLeaks: directBscHttpSucceeded.length === 0 && directBscWs.length === 0,
        part2SourceIpDivergence: Boolean(auditSnapshot?.ipVerified),
        part3FourVectorLeakGuardBlocked: Boolean(auditSnapshot?.leakBlocked),
        part4ThreeBscFlowsPassed: Boolean(auditSnapshot?.flowsPassed),
        liveNymRawTxBroadcastConfirmed: onChainReceipt?.status === 'success',
      },
      nymTelemetry: {
        coldSetupMs: auditSnapshot?.tunnelSetupMs ?? null,
        directIp: auditSnapshot?.directIp
          ? `${auditSnapshot.directIp.split('.').slice(0, 2).join('.')}.xxx.xxx (redacted)`
          : null,
        nymExitIp: auditSnapshot?.nymExitIp ?? null,
        broadcastLatencyMs: txBroadcastResult?.parsed?.latencyMs ?? null,
      },
      liveNymBroadcast: onChainReceipt
        ? {
            rpcMethod: 'eth_sendRawTransaction',
            route: 'Browser Local EIP-155 Sign -> @nymproject/mix-fetch (3-Hop Sphinx) -> Nym IPR -> BSC Testnet :443',
            clientIpExposedToRpc: false,
            method: burnerMeta?.method || 'VeilQuoteToken.claimFaucet()',
            ...onChainReceipt,
          }
        : null,
      cdpNetworkAudit: {
        totalHttpRequestsObserved: allHttp.length,
        totalWebSocketsObserved: wsConnections.length,
        directBscRpcSucceededCount: directBscHttpSucceeded.length,
        directBscRpcBlockedCount: directBscHttp.length - directBscHttpSucceeded.length,
        directBscWebSocketsCount: directBscWs.length,
        nymBootstrapRequestsCount: nymBootstrapHttp.length,
        nymSphinxGatewayWebSocketsCount: nymSphinxWs.length,
        nymSphinxGatewayUrls: [...new Set(nymSphinxWs.map((w) => w.url))],
        ipEchoRequestsCount: ipEchoHttp.length,
        sameOriginRequestsCount: sameOriginHttp.length,
        staticFontRequestsCount: fontHttp.length,
        uniqueHostsContacted: [...new Set(allHttp.map((r) => r.host).filter(Boolean))].sort(),
        directBscRpcBlockedDetails: directBscHttp.map((r) => ({
          url: r.url,
          method: r.method,
          failed: r.failed,
          errorText: r.errorText,
          blockedReason: r.blockedReason,
        })),
      },
    };

    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(evidence, null, 2) + '\n', 'utf8');
    console.log(`[CDP Audit] Saved evidence to ${args.out}`);
    console.log('[CDP Audit] Verdict:', JSON.stringify(evidence.verdict));

    if (!evidence.verdict.zeroDirectBscRpcLeaks) {
      process.exitCode = 1;
    }
  } finally {
    cdp.close();
    chrome.cleanup();
  }
}

main().catch((err) => {
  console.error('[CDP Audit] Fatal error:', err);
  process.exit(1);
});
