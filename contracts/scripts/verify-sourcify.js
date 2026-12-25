/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');

const RPC_URL = process.env.BSC_TESTNET_RPC || 'https://bsc-testnet-rpc.publicnode.com';
const dep = require('../../web/src/lib/deployedContracts.json');

function resolveBuildInfoForContract(artifactsRoot, filePath, contractName) {
  const dbgPath = path.join(artifactsRoot, filePath, `${contractName}.dbg.json`);
  if (fs.existsSync(dbgPath)) {
    const dbg = JSON.parse(fs.readFileSync(dbgPath, 'utf8'));
    const fullBi = path.resolve(path.dirname(dbgPath), dbg.buildInfo);
    if (fs.existsSync(fullBi)) return JSON.parse(fs.readFileSync(fullBi, 'utf8'));
  }
  const biDir = path.join(artifactsRoot, 'build-info');
  const files = fs
    .readdirSync(biDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ f, mtime: fs.statSync(path.join(biDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);

  for (const { f } of files) {
    const bi = JSON.parse(fs.readFileSync(path.join(biDir, f), 'utf8'));
    if (bi?.output?.contracts?.[filePath]?.[contractName]) return bi;
  }
  throw new Error(`No build-info found for ${filePath}:${contractName}`);
}

async function pollVerificationJob(verificationId) {
  const pollUrl = `https://sourcify.dev/server/v2/verify/${verificationId}`;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    try {
      const res = await fetch(pollUrl);
      const json = await res.json().catch(() => ({}));
      if (json.isJobCompleted) return json;
    } catch {}
  }
  return { isJobCompleted: false, error: 'POLL_TIMEOUT' };
}

async function verifyOne(t, artifactsRoot) {
  const [filePath, contractName] = t.contract.split(':');
  // Try ALL build-info files (newest first, plus older deployed build-info if contract was later updated)
  const biDir = path.join(artifactsRoot, 'build-info');
  const biFiles = fs
    .readdirSync(biDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ f, mtime: fs.statSync(path.join(biDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);

  const candidates = [];
  for (const { f } of biFiles) {
    const bi = JSON.parse(fs.readFileSync(path.join(biDir, f), 'utf8'));
    if (bi?.output?.contracts?.[filePath]?.[contractName]) candidates.push(bi);
  }
  if (candidates.length === 0) {
    candidates.push(resolveBuildInfoForContract(artifactsRoot, filePath, contractName));
  }

  const url = `https://sourcify.dev/server/v2/verify/97/${t.address}`;
  let lastOutcome = null;
  let lastStatus = 0;

  for (let idx = 0; idx < candidates.length; idx++) {
    const buildInfo = candidates[idx];
    const body = {
      stdJsonInput: buildInfo.input,
      compilerVersion: buildInfo.solcLongVersion,
      contractIdentifier: `${filePath}:${contractName}`,
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const initJson = await res.json().catch(() => ({}));
    let finalOutcome = initJson;
    if (res.status === 202 && initJson.verificationId) {
      finalOutcome = await pollVerificationJob(initJson.verificationId);
    }

    const match = finalOutcome?.contract?.match || finalOutcome?.match || null;
    const ok =
      (res.status === 409 && initJson.customCode === 'already_verified') ||
      match === 'exact_match' ||
      match === 'match';

    lastOutcome = finalOutcome;
    lastStatus = res.status;
    if (ok) {
      return { ...t, httpStatus: res.status, ok: true, match: match || 'already_verified', outcome: finalOutcome };
    }
  }
  return { ...t, httpStatus: lastStatus, ok: false, match: null, outcome: lastOutcome };
}

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const hub = new ethers.Contract(
    dep.contracts.launchHub,
    [
      'function customDataImpl() view returns (address)',
      'function tradeModuleImpl() view returns (address)',
    ],
    provider
  );
  const [customDataImpl, tradeModuleImpl] = await Promise.all([
    hub.customDataImpl(),
    hub.tradeModuleImpl(),
  ]);
  console.log('Resolved on-chain impls -> customDataImpl:', customDataImpl, '| tradeModuleImpl:', tradeModuleImpl);

  const artifactsRoot = path.resolve(__dirname, '../artifacts');
  const targets = [
    { name: 'VeilQuoteToken (vBNB)', address: dep.contracts.quoteTokenVBNB, contract: 'contracts/tokens/VeilQuoteToken.sol:VeilQuoteToken' },
    { name: 'Groth16EligibilityVerifier', address: dep.contracts.groth16Verifier, contract: 'contracts/zk/Groth16EligibilityVerifier.sol:Groth16EligibilityVerifier' },
    { name: 'VeilFourLaunchHub', address: dep.contracts.launchHub, contract: 'contracts/harness/VeilFourLaunchHub.sol:VeilFourLaunchHub' },
    { name: 'VeilMemeToken (Flagship v4STK)', address: dep.contracts.flagshipToken, contract: 'contracts/tokens/VeilMemeToken.sol:VeilMemeToken' },
    { name: 'ZKPrivacyTradeModule (Impl)', address: tradeModuleImpl, contract: 'contracts/modules/ZKPrivacyTradeModule.sol:ZKPrivacyTradeModule' },
    { name: 'ZKPrivacyCustomData (Impl)', address: customDataImpl, contract: 'contracts/modules/ZKPrivacyCustomData.sol:ZKPrivacyCustomData' },
  ];

  const results = [];
  let failures = 0;
  for (const t of targets) {
    console.log(`Verifying ${t.name} @ ${t.address}...`);
    const r = await verifyOne(t, artifactsRoot);
    console.log(`  -> ${r.ok ? 'VERIFIED' : 'FAILED'} (HTTP ${r.httpStatus}, match=${r.match})`);
    if (!r.ok) failures++;
    results.push({
      name: r.name,
      address: r.address,
      contract: r.contract,
      ok: r.ok,
      match: r.match,
      sourcifyUrl: `https://repo.sourcify.dev/97/${r.address}`,
      bscScanUrl: `https://testnet.bscscan.com/address/${r.address}`,
    });
    await new Promise((res) => setTimeout(res, 500));
  }

  const outDir = path.resolve(__dirname, '../deployments');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'sourcify-verification.json');
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        chainId: 97,
        verifiedAt: new Date().toISOString(),
        verifiedCount: results.length - failures,
        totalCount: results.length,
        contracts: results,
      },
      null,
      2
    ) + '\n'
  );
  console.log(`\nSaved ${outPath} -> ${results.length - failures}/${results.length} verified.`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
