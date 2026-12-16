const hre = require('hardhat');
const fs = require('fs');
const path = require('path');

/**
 * Deploys VeilQuoteToken (vBNB), Groth16EligibilityVerifier, VeilFourLaunchHub,
 * and initializes the flagship VeilFour 4STOCK (v4STK) Private Fair Launch on BSC Testnet (chainId 97).
 *
 * Automatically saves deployed contract addresses to web/src/lib/deployedContracts.json.
 * Hard safety rule: NEVER deploys to chainId 56 (BSC Mainnet) or 4663 (Robinhood Mainnet).
 */
async function main() {
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 97n && network.chainId !== 31337n) {
    throw new Error(`BLOCKED: Only BSC Testnet (97) or local Hardhat (31337) allowed; got chainId ${network.chainId}.`);
  }

  const [deployer] = await hre.ethers.getSigners();
  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log(`Deployer: ${deployer.address}`);
  console.log(`Chain ID: ${network.chainId} | Balance: ${hre.ethers.formatEther(balance)} tBNB`);

  if (balance === 0n && hre.network.name === 'bscTestnet') {
    throw new Error(
      `Deployer ${deployer.address} has 0 tBNB on BSC Testnet. Send ~0.03-0.05 tBNB for deployment gas first.`
    );
  }

  console.log('[1/4] Deploying VeilQuoteToken (vBNB) self-mintable testnet currency...');
  const QuoteToken = await hre.ethers.getContractFactory('VeilQuoteToken');
  const quoteToken = await QuoteToken.deploy();
  await quoteToken.waitForDeployment();
  const quoteTokenAddr = await quoteToken.getAddress();
  console.log('  vBNB deployed:', quoteTokenAddr);

  console.log('[2/4] Deploying Groth16EligibilityVerifier...');
  const Verifier = await hre.ethers.getContractFactory('Groth16EligibilityVerifier');
  const verifier = await Verifier.deploy();
  await verifier.waitForDeployment();
  const verifierAddr = await verifier.getAddress();
  console.log('  Verifier deployed:', verifierAddr);

  console.log('[3/5] Deploying OpenFour Slot-3 & Slot-5 module implementations (EIP-1167 Clones)...');
  const CustomData = await hre.ethers.getContractFactory('ZKPrivacyCustomData');
  const customDataImpl = await CustomData.deploy();
  await customDataImpl.waitForDeployment();
  const customDataImplAddr = await customDataImpl.getAddress();

  const TradeModule = await hre.ethers.getContractFactory('ZKPrivacyTradeModule');
  const tradeModuleImpl = await TradeModule.deploy();
  await tradeModuleImpl.waitForDeployment();
  const tradeModuleImplAddr = await tradeModuleImpl.getAddress();
  console.log('  CustomData Impl:', customDataImplAddr, '| TradeModule Impl:', tradeModuleImplAddr);

  console.log('[4/5] Deploying VeilFourLaunchHub (OpenFourCore-compatible)...');
  const Hub = await hre.ethers.getContractFactory('VeilFourLaunchHub');
  const hub = await Hub.deploy(quoteTokenAddr, verifierAddr, customDataImplAddr, tradeModuleImplAddr);
  await hub.waitForDeployment();
  const hubAddr = await hub.getAddress();
  console.log('  VeilFourLaunchHub deployed:', hubAddr);

  console.log('[5/5] Creating flagship Private Fair Launch: VeilFour 4STOCK (v4STK)...');
  const snapshot = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../test/fixtures/snapshot.json'), 'utf8')
  );

  const launchScope = 12345678901234567890n;
  const tx = await hub.createPrivateLaunch(
    'VeilFour 4STOCK Meme',
    'v4STK',
    hre.ethers.parseEther('100000'),
    86400n * 30n, // 30-day private demo window
    BigInt(snapshot.merkleRoot),
    launchScope,
    [100n, 1000n, 10000n],
    [
      hre.ethers.parseEther('0.5'),
      hre.ethers.parseEther('1.5'),
      hre.ethers.parseEther('3.0'),
    ],
    [100, 60, 25],
    100,
    true
  );
  const receipt = await tx.wait();

  const createdEvent = receipt.logs
    .map((l) => {
      try {
        return hub.interface.parseLog(l);
      } catch {
        return null;
      }
    })
    .find((e) => e && e.name === 'PrivateLaunchCreated');

  const deploymentInfo = {
    deployed: hre.network.name === 'bscTestnet',
    networkName: hre.network.name,
    chainId: Number(network.chainId),
    explorerBaseUrl: 'https://testnet.bscscan.com',
    rpcUrl443: 'https://bsc-testnet-rpc.publicnode.com',
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
    contracts: {
      quoteTokenVBNB: quoteTokenAddr,
      groth16Verifier: verifierAddr,
      launchHub: hubAddr,
      flagshipToken: createdEvent.args.token,
      flagshipTradeModule: createdEvent.args.tradeModule,
      flagshipCustomData: createdEvent.args.customData,
      openFourCoreOfficialTestnet: '0xd6DAC7815A3B007822E0829bcDB3f193041285Db',
    },
    flagshipLaunch: {
      name: 'VeilFour 4STOCK Meme',
      symbol: 'v4STK',
      merkleRoot: snapshot.merkleRoot,
      launchScope: launchScope.toString(),
      createTxHash: receipt.hash,
    },
  };

  const webConfigPath = path.resolve(__dirname, '../../web/src/lib/deployedContracts.json');
  if (hre.network.name === 'bscTestnet') {
    fs.writeFileSync(webConfigPath, JSON.stringify(deploymentInfo, null, 2));
    console.log('\nDEPLOYMENT COMPLETE! Saved to web/src/lib/deployedContracts.json:');
  } else {
    console.log('\nLocal test run complete — skipped overwriting live deployedContracts.json.');
  }
  console.log(JSON.stringify(deploymentInfo, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
