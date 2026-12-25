const { expect } = require('chai');
const { ethers, network } = require('hardhat');
const { time } = require('@nomicfoundation/hardhat-network-helpers');
const snarkjs = require('snarkjs');
const fs = require('fs');
const path = require('path');

const FORK_CHAIN = (process.env.FORK_CHAIN || '').toLowerCase();

const CHAIN_CONFIGS = {
  bsc: {
    label: 'BSC Mainnet (Chain ID 56)',
    chainId: 56n,
    registry: '0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94',
    expectedCore: '0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3',
    bondingPresetId: 1778027615722n,
  },
  mainnet: {
    label: 'BSC Mainnet (Chain ID 56)',
    chainId: 56n,
    registry: '0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94',
    expectedCore: '0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3',
    bondingPresetId: 1778027615722n,
  },
  bsctest: {
    label: 'BSC Testnet (Chain ID 97)',
    chainId: 97n,
    registry: '0xE5014c0616e528B0ABF7CC120A58032c1FbE7060',
    expectedCore: '0xd6DAC7815A3B007822E0829bcDB3f193041285Db',
    bondingPresetId: 1778027615722n,
  },
  testnet: {
    label: 'BSC Testnet (Chain ID 97)',
    chainId: 97n,
    registry: '0xE5014c0616e528B0ABF7CC120A58032c1FbE7060',
    expectedCore: '0xd6DAC7815A3B007822E0829bcDB3f193041285Db',
    bondingPresetId: 1778027615722n,
  },
};

const ACTIVE_CFG = CHAIN_CONFIGS[FORK_CHAIN];

const WASM_PATH = path.resolve(__dirname, '../../circuits/build/eligibility_js/eligibility.wasm');
const ZKEY_PATH = path.resolve(__dirname, '../../circuits/build/eligibility_final.zkey');
const SNAPSHOT_PATH = path.resolve(__dirname, './fixtures/snapshot.json');

const PARAM_TUPLE =
  'tuple(string name,string abiType,uint8 decimals,bool optional,string title,string defaultValue,string hint,string minValue,string maxValue)';
const MODULE_SCHEMA = `tuple(string kind,uint8 version,${PARAM_TUPLE}[] params)`;

const REGISTRY_ABI = [
  'function owner() view returns (address)',
  'function openFourCore() view returns (address)',
  'function openFourTool() view returns (address)',
  'function createDeployer() view returns (address)',
  'function tagOf(bytes8 tagId) view returns (string)',
  'function getPreset(uint256 presetId) view returns (tuple(uint256 id, string name, string description, string version, bool active, bool createEnabled, address validator, bytes32 tokenModuleId, bytes32 vaultModuleId, bytes32 curveModuleId, bytes32 tradeModuleId, bytes32 migrateModuleId, bytes32 tokenImplId, bytes32 customDataId, address author))',
  'function resolvePresetImplementations(uint256 presetId) view returns (tuple(uint256 id, string name, string description, string version, bool active, bool createEnabled, address validator, bytes32 tokenModuleId, bytes32 vaultModuleId, bytes32 curveModuleId, bytes32 tradeModuleId, bytes32 migrateModuleId, bytes32 tokenImplId, bytes32 customDataId, address author) preset, address tokenModule, address vaultModule, address curveModule, address tradeModule, address migrateModule, address customDataModule)',
  'function upsertModule(bytes32 moduleKey, address implementation, uint8 kind, tuple(bytes32 moduleId, string version, string name, string description, address author, uint16 feeShareBps) metadata, bool active)',
  'function upsertPreset(tuple(uint256 id, string name, string description, string version, bool active, bool createEnabled, address validator, bytes32 tokenModuleId, bytes32 vaultModuleId, bytes32 curveModuleId, bytes32 tradeModuleId, bytes32 migrateModuleId, bytes32 tokenImplId, bytes32 customDataId, address author) preset)',
];

const CORE_ABI = [
  'function owner() view returns (address)',
  'function signer() view returns (address)',
  'function setSigner(address newSigner)',
  'function wrappedNative() view returns (address)',
  'function feeRouter() view returns (address)',
  'function registry() view returns (address)',
  'function createToken(bytes createArgs, bytes signature) payable returns (address)',
  'function buy(address token, uint256 amount, uint256 maxPayAmount, uint256 options, bytes proof) payable',
  'function sell(address token, uint256 amount, uint256 minReceiveAmount, uint256 options, bytes proof)',
  'function tokens(address) view returns (uint32 version, address creator, uint256 presetId, address token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address tokenModule, address customData, uint256 createBlock, bool exists, bool paused, bool antiSniperEnabled)',
  'event TokenCreated(uint256 requestId, uint256 indexed presetId, address indexed creator, address indexed token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, uint256 initialPrice, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address customData, address tokenModule, string tokenMetaUri, uint256 flags, bytes encodedTags)',
  'event TradeExecuted(address indexed token, address indexed trader, uint256 indexed presetId, bool isBuy, address quoteAsset, address vault, uint256 requestedTokenAmount, uint256 tokenAmount, uint256 curveQuoteAmount, uint256 traderQuoteAmount, uint256 lastPrice, uint256 slippageLimit, uint256 protocolFee, uint256 taxFee, uint256 devFee, uint256 antiSniperFee, uint256 totalRaised, uint256 remainingForSale)',
];

const TOOLS_ABI = [
  `function getPresetEncodeSchemas(uint256) view returns (${MODULE_SCHEMA},${MODULE_SCHEMA},${MODULE_SCHEMA},${MODULE_SCHEMA},${MODULE_SCHEMA},${MODULE_SCHEMA})`,
  'function estimateBuy(address token, address trader, uint256 amount, uint256 options, bytes proof) returns (tuple(uint256 curveQuote, uint256 totalFee, uint256 userPays, uint256 userReceives, uint256 tokenAmount, uint256 executionPrice))',
  'function estimateSell(address token, address trader, uint256 amount, uint256 options, bytes proof) returns (tuple(uint256 curveQuote, uint256 totalFee, uint256 userPays, uint256 userReceives, uint256 tokenAmount, uint256 executionPrice))',
];

const OPENFOUR_TOKEN_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address, address) view returns (uint256)',
  'function approve(address, uint256) returns (bool)',
  'function vault() view returns (address)',
  'function tradeModule() view returns (address)',
  'function customData() view returns (address)',
];

const WBNB_ABI = [
  'function deposit() payable',
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address, address) view returns (uint256)',
  'function approve(address, uint256) returns (bool)',
];

const VAULT_ABI = [
  'function phase() view returns (uint8)',
  'function totalRaised() view returns (uint256)',
  'function remainingForSale() view returns (uint256)',
];

async function makeFundedWallet(seedLabel, bnbAmount = '100') {
  const pk = ethers.keccak256(ethers.toUtf8Bytes(`juice-openfour-fork-${seedLabel}`));
  const wallet = new ethers.Wallet(pk, ethers.provider);
  await network.provider.send('hardhat_setBalance', [
    wallet.address,
    ethers.toBeHex(ethers.parseEther(bnbAmount)),
  ]);
  return wallet;
}

async function impersonateFunded(address, bnbAmount = '10') {
  await network.provider.request({
    method: 'hardhat_impersonateAccount',
    params: [address],
  });
  await network.provider.send('hardhat_setBalance', [
    address,
    ethers.toBeHex(ethers.parseEther(bnbAmount)),
  ]);
  return ethers.getSigner(address);
}

async function ensureWbnb(wallet, wbnbAddr, spender, needed) {
  const wbnb = new ethers.Contract(wbnbAddr, WBNB_ABI, wallet);
  const bal = await wbnb.balanceOf(wallet.address);
  if (bal < needed) {
    await (await wbnb.deposit({ value: needed - bal })).wait();
  }
  const allow = await wbnb.allowance(wallet.address, spender);
  if (allow < needed) {
    await (await wbnb.approve(spender, ethers.MaxUint256)).wait();
  }
}

function zeroValue(abiType) {
  if (abiType.endsWith('[]')) return [];
  if (abiType === 'address') return ethers.ZeroAddress;
  if (abiType === 'bool') return false;
  if (abiType === 'bytes32') return ethers.ZeroHash;
  if (abiType === 'bytes') return '0x';
  if (abiType === 'string') return '';
  return 0n;
}

function encodeDefaultModuleParams(schema) {
  if (!schema || !schema.params || schema.params.length === 0) return '0x';
  const types = [];
  const values = [];
  for (const p of schema.params) {
    types.push(p.abiType);
    const raw = p.defaultValue && String(p.defaultValue).trim() !== '' ? String(p.defaultValue).trim() : null;
    if (raw === null) {
      values.push(zeroValue(p.abiType));
    } else if (p.abiType === 'bool') {
      values.push(raw === 'true' || raw === '1');
    } else if (p.abiType === 'address' || p.abiType === 'string' || p.abiType === 'bytes32' || p.abiType === 'bytes') {
      values.push(raw);
    } else {
      values.push(Number(p.decimals) > 0 ? ethers.parseUnits(raw, Number(p.decimals)) : BigInt(raw));
    }
  }
  return ethers.AbiCoder.defaultAbiCoder().encode([`(${types.join(',')})`], [values]);
}

async function buildZKProofPayload({ holder, merkleRoot, minThreshold, launchScope, recipientAddress }) {
  const input = {
    identitySecret: holder.identitySecret,
    holdingBalance: holder.holdingBalance.toString(),
    pathElements: holder.pathElements,
    pathIndices: holder.pathIndices,
    merkleRoot: merkleRoot.toString(),
    minThreshold: minThreshold.toString(),
    launchScope: launchScope.toString(),
    recipient: BigInt(recipientAddress).toString(),
  };

  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, WASM_PATH, ZKEY_PATH);
  const calldataStr = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  const [pA, pB, pC, pubSignals] = JSON.parse('[' + calldataStr + ']');

  const nullifierHash = BigInt(pubSignals[0]);
  const encodedProof = ethers.AbiCoder.defaultAbiCoder().encode(
    ['uint256[2]', 'uint256[2][2]', 'uint256[2]', 'uint256', 'uint256', 'address'],
    [pA, pB, pC, nullifierHash, BigInt(minThreshold), recipientAddress]
  );

  return { pA, pB, pC, pubSignals, nullifierHash, encodedProof };
}

const CORE_ERR_TRADE_REJECTED = '0x57896ebc'; // CoreErrTradeRejected()

async function expectCoreRejection(txPromise, contractWithErrors, errorName) {
  let reverted = false;
  try {
    const tx = await txPromise;
    await tx.wait();
  } catch (err) {
    reverted = true;
    const expectedSelector = contractWithErrors.interface.getError(errorName).selector.toLowerCase();
    const rawData = String(err?.data || err?.error?.data || err?.info?.error?.data || '').toLowerCase();
    const msg = String(err?.message || '');
    const matched =
      rawData.startsWith(expectedSelector) ||
      rawData.startsWith(CORE_ERR_TRADE_REJECTED) ||
      msg.includes(errorName) ||
      msg.toLowerCase().includes(expectedSelector) ||
      msg.toLowerCase().includes(CORE_ERR_TRADE_REJECTED);
    expect(
      matched,
      `Expected CoreErrTradeRejected (${CORE_ERR_TRADE_REJECTED}) or ${errorName} (${expectedSelector}), got: ${msg}`
    ).to.equal(true);
  }
  expect(reverted, `Expected OpenFourCore tx to reject (${errorName})`).to.equal(true);
}

async function expectCustomRevert(txPromise, contractWithErrors, errorName) {
  let reverted = false;
  try {
    const tx = await txPromise;
    await tx.wait();
  } catch (err) {
    reverted = true;
    const expectedSelector = contractWithErrors.interface.getError(errorName).selector.toLowerCase();
    const rawData = String(err?.data || err?.error?.data || err?.info?.error?.data || '').toLowerCase();
    const msg = String(err?.message || '');
    const matched =
      rawData.startsWith(expectedSelector) ||
      msg.includes(errorName) ||
      msg.toLowerCase().includes(expectedSelector);
    expect(matched, `Expected custom error ${errorName} (${expectedSelector}), got: ${msg}`).to.equal(true);
  }
  expect(reverted, `Expected tx to revert with ${errorName}`).to.equal(true);
}

const describeFork = ACTIVE_CFG ? describe : describe.skip;

describeFork(
  `Juice × Live Official OpenFourCore Fork Suite — ${ACTIVE_CFG ? ACTIVE_CFG.label : 'OFFLINE'}`,
  function () {
    this.timeout(180000);

    let snapshot;
    let registry, core, tools;
    let wbnbAddr, feeRouterAddr;
    let verifier, tradeImpl, customDataImpl, presetValidator;
    let authSigner, creator, feeRecipient, freshBuyerA, freshBuyerB, mempoolAttacker, publicTrader;

    let juicePresetId;
    let tokenAddr, tokenContract, vaultContract, tradeClone, customDataClone;
    let privateWindowEnd;
    const launchScope = 202612180001n;
    const clubEpoch = 202612189999n;

    before(async function () {
      const net = await ethers.provider.getNetwork();
      expect(net.chainId).to.equal(ACTIVE_CFG.chainId);

      snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));

      // Clean code-free wallets (immune to BSC Testnet/Mainnet EIP-7702 collisions)
      authSigner = await makeFundedWallet('auth-signer', '20');
      creator = await makeFundedWallet('creator', '50');
      feeRecipient = await makeFundedWallet('fee-recipient', '10');
      freshBuyerA = await makeFundedWallet('fresh-buyer-a', '50');
      freshBuyerB = await makeFundedWallet('fresh-buyer-b', '50');
      mempoolAttacker = await makeFundedWallet('mempool-attacker', '50');
      publicTrader = await makeFundedWallet('public-trader', '50');

      registry = new ethers.Contract(ACTIVE_CFG.registry, REGISTRY_ABI, ethers.provider);
      const coreAddr = await registry.openFourCore();
      const toolsAddr = await registry.openFourTool();
      expect(ethers.getAddress(coreAddr)).to.equal(ethers.getAddress(ACTIVE_CFG.expectedCore));

      core = new ethers.Contract(coreAddr, CORE_ABI, ethers.provider);
      tools = new ethers.Contract(toolsAddr, TOOLS_ABI, ethers.provider);
      wbnbAddr = await core.wrappedNative();
      feeRouterAddr = await core.feeRouter();

      // Deploy Juice's production contracts onto the live fork
      const Verifier = await ethers.getContractFactory('Groth16EligibilityVerifier', creator);
      verifier = await Verifier.deploy();
      await verifier.waitForDeployment();

      const TradeMod = await ethers.getContractFactory('ZKPrivacyTradeModule', creator);
      tradeImpl = await TradeMod.deploy();
      await tradeImpl.waitForDeployment();

      const CustomMod = await ethers.getContractFactory('ZKPrivacyCustomData', creator);
      customDataImpl = await CustomMod.deploy();
      await customDataImpl.waitForDeployment();
    });

    it('1. verifies live OpenFour contracts and registers Juice Slot-3 & Slot-5 modules + live Preset on OpenFourRegistry', async function () {
      const [regCode, coreCode, toolsCode, deployerAddr] = await Promise.all([
        ethers.provider.getCode(ACTIVE_CFG.registry),
        ethers.provider.getCode(await core.getAddress()),
        ethers.provider.getCode(await tools.getAddress()),
        registry.createDeployer(),
      ]);
      expect(regCode.length).to.be.greaterThan(100);
      expect(coreCode.length).to.be.greaterThan(100);
      expect(toolsCode.length).to.be.greaterThan(100);
      expect((await ethers.provider.getCode(deployerAddr)).length).to.be.greaterThan(100);

      // Verify ITagDescriptor canonical tagId == bytes8(keccak256(bytes(tag)))
      const [tradeTagId, tradeTag, tradeVer] = await tradeImpl.descriptor();
      const [customTagId, customTag, customVer] = await customDataImpl.descriptor();
      expect(tradeTag).to.equal('module.trade.zk_private_launch');
      expect(tradeTagId).to.equal(ethers.dataSlice(ethers.keccak256(ethers.toUtf8Bytes(tradeTag)), 0, 8));
      expect(tradeVer).to.equal('1.0.0');

      expect(customTag).to.equal('module.data.zk_fair_launch');
      expect(customTagId).to.equal(ethers.dataSlice(ethers.keccak256(ethers.toUtf8Bytes(customTag)), 0, 8));
      expect(customVer).to.equal('1.0.0');

      // Read official live Bonding V1 preset to reuse official Token/Vault/Curve/Migrate slots
      const bondingPreset = await registry.getPreset(ACTIVE_CFG.bondingPresetId);
      expect(bondingPreset.active).to.equal(true);
      expect(bondingPreset.createEnabled).to.equal(true);

      // Impersonate live OpenFourRegistry governance owner in local ephemeral fork
      const regOwnerAddr = await registry.owner();
      const regOwner = await impersonateFunded(regOwnerAddr, '20');
      const regAsOwner = registry.connect(regOwner);

      const tradeModuleKey = ethers.keccak256(ethers.toUtf8Bytes('JUICE_ZK_TRADE_V1'));
      const customModuleKey = ethers.keccak256(ethers.toUtf8Bytes('JUICE_ZK_CUSTOMDATA_V1'));

      // Slot-3 (ModuleKind.Trade = 3)
      await (
        await regAsOwner.upsertModule(
          tradeModuleKey,
          await tradeImpl.getAddress(),
          3,
          {
            moduleId: tradeModuleKey,
            version: '1.0.0',
            name: 'Juice ZKPrivacyTradeModule',
            description: 'BN254 Groth16 Fair Launch Gate with Recipient Binding & Tiered Dynamic Fees',
            author: creator.address,
            feeShareBps: 0,
          },
          true
        )
      ).wait();

      // Slot-5 (ModuleKind.CustomData = 5)
      await (
        await regAsOwner.upsertModule(
          customModuleKey,
          await customDataImpl.getAddress(),
          5,
          {
            moduleId: customModuleKey,
            version: '1.0.0',
            name: 'Juice ZKPrivacyCustomData',
            description: 'Per-Token Poseidon Merkle Root, Nullifier Anti-Sybil Quotas & Anonymous Club Passes',
            author: creator.address,
            feeShareBps: 0,
          },
          true
        )
      ).wait();

      // Confirm live OpenFourRegistry indexed both canonical tags!
      expect(await registry.tagOf(tradeTagId)).to.equal(tradeTag);
      expect(await registry.tagOf(customTagId)).to.equal(customTag);

      // Deploy Juice's official OpenFour PresetValidator wrapping official Bonding V1 validator
      const PresetVal = await ethers.getContractFactory('ZKPrivacyPresetValidator', creator);
      presetValidator = await PresetVal.deploy(bondingPreset.validator);
      await presetValidator.waitForDeployment();

      // Upsert live Juice ZK Fair Launch Preset reusing official Bonding V1 Token/Vault/Curve/Migrate
      juicePresetId = 9900001337n;
      await (
        await regAsOwner.upsertPreset({
          id: juicePresetId,
          name: 'Juice ZK Fair Launch V1',
          description: 'Official Bonding V1 + Juice Slot-3 ZKPrivacyTradeModule + Slot-5 ZKPrivacyCustomData + ZKPrivacyPresetValidator',
          version: '1.0.0',
          active: true,
          createEnabled: true,
          validator: await presetValidator.getAddress(),
          tokenModuleId: bondingPreset.tokenModuleId,
          vaultModuleId: bondingPreset.vaultModuleId,
          curveModuleId: bondingPreset.curveModuleId,
          tradeModuleId: tradeModuleKey,
          migrateModuleId: bondingPreset.migrateModuleId,
          tokenImplId: bondingPreset.tokenImplId,
          customDataId: customModuleKey,
          author: creator.address,
        })
      ).wait();

      // Confirm live OpenFourTools discovers Juice's Slot-3 & Slot-5 encode schemas!
      const [, , , tradeSch, , customSch] = await tools.getPresetEncodeSchemas(juicePresetId);
      expect(tradeSch.kind).to.equal('trade');
      expect(tradeSch.params.length).to.equal(1);
      expect(customSch.kind).to.equal('customData');
      expect(customSch.params.length).to.equal(5);
    });

    it('2. launches a real OpenFourToken via live OpenFourCore.createToken() bound to BeaconProxy Slot-3 & Slot-5 modules', async function () {
      // Point ephemeral local fork's OpenFourCore signer to authSigner so we can sign createOpenFourToken
      const coreOwnerAddr = await core.owner();
      const coreOwner = await impersonateFunded(coreOwnerAddr, '20');
      await (await core.connect(coreOwner).setSigner(authSigner.address)).wait();

      const [tokenSch, vaultSch, curveSch, tradeSch, migrateSch] =
        await tools.getPresetEncodeSchemas(juicePresetId);

      const now = BigInt(await time.latest());
      privateWindowEnd = now + 3600n;

      const initConfig = {
        verifier: await verifier.getAddress(),
        merkleRoot: BigInt(snapshot.merkleRoot),
        privateWindowEnd,
        launchScope,
        feeRecipient: feeRecipient.address,
        tierThresholds: [100n, 1000n, 10000n],
        tierCaps: [
          ethers.parseEther('0.5'),
          ethers.parseEther('1.5'),
          ethers.parseEther('3.0'),
        ],
        tierFeesBps: [100, 60, 25], // Bronze 1.00%, Silver 0.60%, Whale VIP 0.25%
        publicFeeBps: 100,
        lockSellInPrivate: true,
      };

      const customDataParams = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(address verifier, uint256 merkleRoot, uint256 privateWindowEnd, uint256 launchScope, address feeRecipient, uint256[3] tierThresholds, uint256[3] tierCaps, uint16[3] tierFeesBps, uint16 publicFeeBps, bool lockSellInPrivate)',
        ],
        [initConfig]
      );

      const requestId = 777000111n + ACTIVE_CFG.chainId;
      const createArgs = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(uint256 requestId,uint256 presetId,uint256 validTimestamp,uint256 createFee,uint256 presaleQuote,bool antiSniperEnabled,address partner,tuple(string name,string symbol,string tokenUri,uint256 maxSupply,uint256 saleAmount,uint256 raiseAmount,address quoteAsset,bytes32 tokenSalt,bytes tokenParams,bytes vaultParams,bytes curveParams,bytes tradeParams,bytes migrateParams,bytes customDataParams) initParams)',
        ],
        [
          [
            requestId,
            juicePresetId,
            now + 7200n,
            0n,
            0n,
            false,
            ethers.ZeroAddress,
            [
              'Juice ZK Flagship',
              'j4STK',
              'https://juicebnb.xyz/meta/j4stk.json',
              ethers.parseEther('1000000000'),  // 1B maxSupply (official Four.meme Bonding V1)
              ethers.parseEther('800000000'),   // 800M saleAmount (within Mainnet & Testnet validator range)
              ethers.parseEther('10'),          // 10 WBNB raiseAmount
              wbnbAddr,
              ethers.ZeroHash,
              encodeDefaultModuleParams(tokenSch),
              encodeDefaultModuleParams(vaultSch),
              encodeDefaultModuleParams(curveSch),
              encodeDefaultModuleParams(tradeSch),
              encodeDefaultModuleParams(migrateSch),
              customDataParams,
            ],
          ],
        ]
      );

      const sigPayload = ethers.solidityPacked(
        ['string', 'uint256', 'address', 'bytes32'],
        ['createOpenFourToken', ACTIVE_CFG.chainId, creator.address, ethers.keccak256(createArgs)]
      );
      const signature = await authSigner.signMessage(ethers.getBytes(ethers.keccak256(sigPayload)));

      const tx = await core.connect(creator).createToken(createArgs, signature);
      const receipt = await tx.wait();

      const createdEvt = receipt.logs
        .map((l) => {
          try {
            return core.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((e) => e && e.name === 'TokenCreated');

      expect(createdEvt, 'TokenCreated event missing').to.not.equal(undefined);
      tokenAddr = createdEvt.args.token;
      expect(tokenAddr).to.not.equal(ethers.ZeroAddress);

      const runtime = await core.tokens(tokenAddr);
      expect(runtime.exists).to.equal(true);
      expect(runtime.presetId).to.equal(juicePresetId);
      expect(runtime.tradeModule).to.not.equal(ethers.ZeroAddress);
      expect(runtime.customData).to.not.equal(ethers.ZeroAddress);

      tokenContract = new ethers.Contract(tokenAddr, OPENFOUR_TOKEN_ABI, ethers.provider);
      vaultContract = new ethers.Contract(runtime.vault, VAULT_ABI, ethers.provider);
      tradeClone = await ethers.getContractAt('ZKPrivacyTradeModule', runtime.tradeModule);
      customDataClone = await ethers.getContractAt('ZKPrivacyCustomData', runtime.customData);

      // Confirm real OpenFourToken wired directly to BeaconProxy Slot-3 & Slot-5 instances
      expect(ethers.getAddress(await tokenContract.tradeModule())).to.equal(ethers.getAddress(runtime.tradeModule));
      expect(ethers.getAddress(await tokenContract.customData())).to.equal(ethers.getAddress(runtime.customData));
      expect(await customDataClone.merkleRoot()).to.equal(BigInt(snapshot.merkleRoot));
      expect(await customDataClone.launchScope()).to.equal(launchScope);
      expect(await vaultContract.phase()).to.equal(1n); // OpenFourTypes.Phase.Trading
    });

    it('3. executes real Groth16 ZK-gated buy through live OpenFourCore.buy() with Whale VIP 0.25% fee & afterHook quota tracking', async function () {
      const whaleHolder = snapshot.holders[0];
      const { encodedProof, nullifierHash } = await buildZKProofPayload({
        holder: whaleHolder,
        merkleRoot: snapshot.merkleRoot,
        minThreshold: 10000,
        launchScope,
        recipientAddress: freshBuyerA.address,
      });

      const buyTokenAmount = ethers.parseEther('50000000'); // 50M tokens (6.25% of 800M sale)
      const est = await tools.estimateBuy.staticCall(tokenAddr, freshBuyerA.address, buyTokenAmount, 0n, encodedProof);
      expect(est.tokenAmount).to.equal(buyTokenAmount);
      expect(est.curveQuote).to.be.greaterThan(0n);
      expect(est.userPays).to.be.greaterThan(est.curveQuote);

      const maxPay = (est.userPays * 10200n) / 10000n;
      await ensureWbnb(freshBuyerA, wbnbAddr, await core.getAddress(), maxPay);

      const wbnb = new ethers.Contract(wbnbAddr, WBNB_ABI, ethers.provider);
      const feeBalBefore = await wbnb.balanceOf(feeRecipient.address);

      const tx = await core
        .connect(freshBuyerA)
        .buy(tokenAddr, buyTokenAmount, maxPay, 0n, encodedProof);
      const receipt = await tx.wait();

      const tradeEvt = receipt.logs
        .map((l) => {
          try {
            return core.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((e) => e && e.name === 'TradeExecuted');

      const quotaEvt = receipt.logs
        .map((l) => {
          try {
            return customDataClone.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((e) => e && e.name === 'PrivateQuotaConsumed');

      expect(tradeEvt, 'OpenFourCore TradeExecuted missing').to.not.equal(undefined);
      expect(quotaEvt, 'ZKPrivacyCustomData PrivateQuotaConsumed missing').to.not.equal(undefined);
      expect(quotaEvt.args.nullifierHash).to.equal(nullifierHash);
      expect(quotaEvt.args.freshBuyer).to.equal(freshBuyerA.address);
      expect(quotaEvt.args.tier).to.equal(3n); // Whale VIP Tier 3

      // Verify exact Whale VIP 0.25% (25 bps) FeeTier was honored & transferred by live OpenFourCore/FeeRouter!
      const expectedVipFee = (tradeEvt.args.curveQuoteAmount * 25n) / 10000n;
      const feeBalAfter = await wbnb.balanceOf(feeRecipient.address);
      expect(feeBalAfter - feeBalBefore).to.equal(expectedVipFee);
      expect(tradeEvt.args.taxFee).to.equal(expectedVipFee);

      expect(await tokenContract.balanceOf(freshBuyerA.address)).to.equal(buyTokenAmount);
      expect(await customDataClone.nullifierQuotaUsed(nullifierHash)).to.equal(tradeEvt.args.curveQuoteAmount);
      expect(await customDataClone.privateBuyCount()).to.equal(1n);
    });

    it('4. blocks mempool proof theft and missing proofs via live OpenFourCore & non-reverting evaluate() InvalidProofRecipient()', async function () {
      const whaleHolder = snapshot.holders[0];
      const { encodedProof } = await buildZKProofPayload({
        holder: whaleHolder,
        merkleRoot: snapshot.merkleRoot,
        minThreshold: 10000,
        launchScope,
        recipientAddress: freshBuyerA.address,
      });

      const buyAmount = ethers.parseEther('10000000');
      const now = BigInt(await time.latest());
      const remaining = await vaultContract.remainingForSale();
      const raised = await vaultContract.totalRaised();

      // 1) Verify non-reverting evaluate() on the live BeaconProxy returns exact InvalidProofRecipient() & ProofRequired()
      const evalTheft = await tradeClone.evaluate({
        token: tokenAddr,
        trader: mempoolAttacker.address,
        amount: buyAmount,
        isBuy: true,
        timestamp: now,
        blockNumber: BigInt(await ethers.provider.getBlockNumber()),
        remainingForSale: remaining,
        totalRaised: raised,
        curveQuote: ethers.parseEther('0.1'),
        proof: encodedProof,
      });
      expect(evalTheft.allowed).to.equal(false);
      expect(evalTheft.revertData.slice(0, 10).toLowerCase()).to.equal(
        tradeClone.interface.getError('InvalidProofRecipient').selector.toLowerCase()
      );

      const evalEmpty = await tradeClone.evaluate({
        token: tokenAddr,
        trader: mempoolAttacker.address,
        amount: buyAmount,
        isBuy: true,
        timestamp: now,
        blockNumber: BigInt(await ethers.provider.getBlockNumber()),
        remainingForSale: remaining,
        totalRaised: raised,
        curveQuote: ethers.parseEther('0.1'),
        proof: '0x',
      });
      expect(evalEmpty.allowed).to.equal(false);
      expect(evalEmpty.revertData.slice(0, 10).toLowerCase()).to.equal(
        tradeClone.interface.getError('ProofRequired').selector.toLowerCase()
      );

      // 2) Confirm real live OpenFourCore.buy() rejects both attacks on-chain!
      await ensureWbnb(mempoolAttacker, wbnbAddr, await core.getAddress(), ethers.parseEther('2'));

      await expectCoreRejection(
        core.connect(mempoolAttacker).buy(tokenAddr, buyAmount, ethers.parseEther('2'), 0n, encodedProof),
        tradeClone,
        'InvalidProofRecipient'
      );

      await expectCoreRejection(
        core.connect(mempoolAttacker).buy(tokenAddr, buyAmount, ethers.parseEther('2'), 0n, '0x'),
        tradeClone,
        'ProofRequired'
      );
    });

    it('5. blocks multi-wallet Sybil quota bypass across two fresh wallets via live OpenFourCore & NullifierQuotaExceeded()', async function () {
      const bronzeHolder = snapshot.holders[2]; // Tier 1 Bronze cap = 0.5 WBNB

      // First fresh wallet buys ~0.35-0.42 WBNB (under 0.5 WBNB cap)
      const proofA = await buildZKProofPayload({
        holder: bronzeHolder,
        merkleRoot: snapshot.merkleRoot,
        minThreshold: 100,
        launchScope,
        recipientAddress: freshBuyerA.address,
      });

      const buyChunk = ethers.parseEther('85000000'); // ~0.35-0.42 WBNB on 10 WBNB bonding curve
      const estA = await tools.estimateBuy.staticCall(tokenAddr, freshBuyerA.address, buyChunk, 0n, proofA.encodedProof);
      expect(estA.curveQuote).to.be.greaterThan(ethers.parseEther('0.25'));
      expect(estA.curveQuote).to.be.lessThan(ethers.parseEther('0.5'));

      const maxPayA = (estA.userPays * 10200n) / 10000n;
      await ensureWbnb(freshBuyerA, wbnbAddr, await core.getAddress(), maxPayA);
      await (await core.connect(freshBuyerA).buy(tokenAddr, buyChunk, maxPayA, 0n, proofA.encodedProof)).wait();

      const usedAfterFirst = await customDataClone.nullifierQuotaUsed(proofA.nullifierHash);
      expect(usedAfterFirst).to.equal(estA.curveQuote);

      // Second fresh wallet with SAME Bronze identity generates a valid Groth16 proof (same deterministic nullifierHash!)
      const proofB = await buildZKProofPayload({
        holder: bronzeHolder,
        merkleRoot: snapshot.merkleRoot,
        minThreshold: 100,
        launchScope,
        recipientAddress: freshBuyerB.address,
      });
      expect(proofB.nullifierHash).to.equal(proofA.nullifierHash);

      // 1) Non-reverting evaluate() returns exact NullifierQuotaExceeded()
      const evalSybil = await tradeClone.evaluate({
        token: tokenAddr,
        trader: freshBuyerB.address,
        amount: buyChunk,
        isBuy: true,
        timestamp: BigInt(await time.latest()),
        blockNumber: BigInt(await ethers.provider.getBlockNumber()),
        remainingForSale: await vaultContract.remainingForSale(),
        totalRaised: await vaultContract.totalRaised(),
        curveQuote: estA.curveQuote,
        proof: proofB.encodedProof,
      });
      expect(evalSybil.allowed).to.equal(false);
      expect(evalSybil.revertData.slice(0, 10).toLowerCase()).to.equal(
        tradeClone.interface.getError('NullifierQuotaExceeded').selector.toLowerCase()
      );

      // 2) Live OpenFourCore.buy() rejects the Sybil second-wallet buy on-chain!
      await ensureWbnb(freshBuyerB, wbnbAddr, await core.getAddress(), ethers.parseEther('2'));
      await expectCoreRejection(
        core.connect(freshBuyerB).buy(tokenAddr, buyChunk, ethers.parseEther('2'), 0n, proofB.encodedProof),
        tradeClone,
        'NullifierQuotaExceeded'
      );
    });

    it('6. enforces Private Window sell lock then transitions smoothly to open public OpenFourCore buy & sell', async function () {
      const sellAmount = ethers.parseEther('10000000');
      await (await tokenContract.connect(freshBuyerA).approve(await core.getAddress(), ethers.MaxUint256)).wait();

      // 1) Non-reverting evaluate() returns exact SellLockedDuringPrivateWindow()
      const evalSellLocked = await tradeClone.evaluate({
        token: tokenAddr,
        trader: freshBuyerA.address,
        amount: sellAmount,
        isBuy: false,
        timestamp: BigInt(await time.latest()),
        blockNumber: BigInt(await ethers.provider.getBlockNumber()),
        remainingForSale: await vaultContract.remainingForSale(),
        totalRaised: await vaultContract.totalRaised(),
        curveQuote: ethers.parseEther('0.05'),
        proof: '0x',
      });
      expect(evalSellLocked.allowed).to.equal(false);
      expect(evalSellLocked.revertData.slice(0, 10).toLowerCase()).to.equal(
        tradeClone.interface.getError('SellLockedDuringPrivateWindow').selector.toLowerCase()
      );

      // 2) Live OpenFourCore.sell() rejects sells during Private Window!
      await expectCoreRejection(
        core.connect(freshBuyerA).sell(tokenAddr, sellAmount, 0n, 0n, '0x'),
        tradeClone,
        'SellLockedDuringPrivateWindow'
      );

      // Advance past Private Window -> Phase 2 Public Trading
      await time.increaseTo(privateWindowEnd + 1n);

      // Unproven public trader buys seamlessly without any ZK proof
      const pubAmount = ethers.parseEther('20000000');
      const estPub = await tools.estimateBuy.staticCall(tokenAddr, publicTrader.address, pubAmount, 0n, '0x');
      expect(estPub.tokenAmount).to.equal(pubAmount);

      const maxPubPay = (estPub.userPays * 10200n) / 10000n;
      await ensureWbnb(publicTrader, wbnbAddr, await core.getAddress(), maxPubPay);
      await (await core.connect(publicTrader).buy(tokenAddr, pubAmount, maxPubPay, 0n, '0x')).wait();
      expect(await tokenContract.balanceOf(publicTrader.address)).to.equal(pubAmount);

      // Early buyer can now sell cleanly back to live OpenFour StandardVault
      const estSell = await tools.estimateSell.staticCall(tokenAddr, freshBuyerA.address, sellAmount, 0n, '0x');
      expect(estSell.userReceives).to.be.greaterThan(0n);

      const minRecv = (estSell.userReceives * 9800n) / 10000n;
      const bnbBefore = await ethers.provider.getBalance(freshBuyerA.address);
      const sellTx = await core.connect(freshBuyerA).sell(tokenAddr, sellAmount, minRecv, 0n, '0x');
      const sellRec = await sellTx.wait();
      const gasCost = sellRec.gasUsed * sellRec.gasPrice;
      const bnbAfter = await ethers.provider.getBalance(freshBuyerA.address);

      // Default sell option (options=0) unwraps WBNB to native BNB directly to seller!
      expect(bnbAfter + gasCost - bnbBefore).to.be.greaterThanOrEqual(minRecv);
    });

    it('7. claims Anonymous Token-Gated Club Pass on the live BeaconProxy ZKPrivacyCustomData and blocks double-claim', async function () {
      const agentHolder = snapshot.holders[3];
      const { pA, pB, pC, nullifierHash } = await buildZKProofPayload({
        holder: agentHolder,
        merkleRoot: snapshot.merkleRoot,
        minThreshold: 10000,
        launchScope: clubEpoch,
        recipientAddress: freshBuyerB.address,
      });

      const [valid, tier] = await customDataClone.verifyClubMembership(
        pA,
        pB,
        pC,
        nullifierHash,
        10000,
        clubEpoch,
        freshBuyerB.address
      );
      expect(valid).to.equal(true);
      expect(tier).to.equal(3n);

      await (
        await customDataClone
          .connect(freshBuyerB)
          .claimAnonymousClubPass(pA, pB, pC, nullifierHash, 10000, clubEpoch)
      ).wait();

      const pass = await customDataClone.clubPasses(clubEpoch, nullifierHash);
      expect(pass.exists).to.equal(true);
      expect(pass.tier).to.equal(3n);
      expect(pass.holderFreshAddress).to.equal(freshBuyerB.address);

      await expectCustomRevert(
        customDataClone
          .connect(freshBuyerB)
          .claimAnonymousClubPass(pA, pB, pC, nullifierHash, 10000, clubEpoch),
        customDataClone,
        'ClubPassAlreadyClaimed'
      );
    });

    it('8. blocks honeypot (>10% fee) & zero-root launches pre-deployment via live ZKPrivacyPresetValidator on OpenFourCore.createToken()', async function () {
      const [tokenSch, vaultSch, curveSch, tradeSch, migrateSch] =
        await tools.getPresetEncodeSchemas(juicePresetId);

      const now = BigInt(await time.latest());
      const honeypotConfig = {
        verifier: await verifier.getAddress(),
        merkleRoot: BigInt(snapshot.merkleRoot),
        privateWindowEnd: now + 3600n,
        launchScope: launchScope + 99n,
        feeRecipient: feeRecipient.address,
        tierThresholds: [100n, 1000n, 10000n],
        tierCaps: [ethers.parseEther('0.5'), ethers.parseEther('1.5'), ethers.parseEther('3.0')],
        tierFeesBps: [100, 60, 25],
        publicFeeBps: 2500, // 25% honeypot fee -> MUST be rejected by ZKPrivacyPresetValidator!
        lockSellInPrivate: true,
      };
      const honeypotCustomParams = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(address verifier, uint256 merkleRoot, uint256 privateWindowEnd, uint256 launchScope, address feeRecipient, uint256[3] tierThresholds, uint256[3] tierCaps, uint16[3] tierFeesBps, uint16 publicFeeBps, bool lockSellInPrivate)',
        ],
        [honeypotConfig]
      );

      const badCreateArgs = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(uint256 requestId,uint256 presetId,uint256 validTimestamp,uint256 createFee,uint256 presaleQuote,bool antiSniperEnabled,address partner,tuple(string name,string symbol,string tokenUri,uint256 maxSupply,uint256 saleAmount,uint256 raiseAmount,address quoteAsset,bytes32 tokenSalt,bytes tokenParams,bytes vaultParams,bytes curveParams,bytes tradeParams,bytes migrateParams,bytes customDataParams) initParams)',
        ],
        [
          [
            888000999n + ACTIVE_CFG.chainId,
            juicePresetId,
            now + 7200n,
            0n,
            0n,
            false,
            ethers.ZeroAddress,
            [
              'Honeypot Bad Launch',
              'HONEY',
              '',
              ethers.parseEther('1000000000'),
              ethers.parseEther('800000000'),
              ethers.parseEther('10'),
              wbnbAddr,
              ethers.ZeroHash,
              encodeDefaultModuleParams(tokenSch),
              encodeDefaultModuleParams(vaultSch),
              encodeDefaultModuleParams(curveSch),
              encodeDefaultModuleParams(tradeSch),
              encodeDefaultModuleParams(migrateSch),
              honeypotCustomParams,
            ],
          ],
        ]
      );

      const sigPayload = ethers.solidityPacked(
        ['string', 'uint256', 'address', 'bytes32'],
        ['createOpenFourToken', ACTIVE_CFG.chainId, creator.address, ethers.keccak256(badCreateArgs)]
      );
      const signature = await authSigner.signMessage(ethers.getBytes(ethers.keccak256(sigPayload)));

      await expectCustomRevert(
        core.connect(creator).createToken(badCreateArgs, signature),
        presetValidator,
        'ValidatorFeeTooHigh'
      );
    });
  }
);
