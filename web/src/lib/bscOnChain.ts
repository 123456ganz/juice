'use client';

import {
  createWalletClient,
  custom,
  parseEther,
  formatEther,
  decodeEventLog,
  decodeErrorResult,
  BaseError,
  ContractFunctionRevertedError,
  type Hex,
  type Address,
  createPublicClient,
} from 'viem';
import { bscTestnet } from 'viem/chains';
import deployedData from './deployedContracts.json';

export const DEPLOYED = deployedData;

// Safe per-tx gas ceiling well below BSC Testnet's EIP-7825 (16,777,216) cap
const MAX_SAFE_TX_GAS = 8_000_000n;

const ALL_CUSTOM_ERRORS_ABI = [
  { type: 'error', name: 'ProofRequired', inputs: [] },
  { type: 'error', name: 'MalformedProofPayload', inputs: [{ name: 'byteLength', type: 'uint256' }] },
  {
    type: 'error',
    name: 'InvalidProofRecipient',
    inputs: [
      { name: 'boundRecipient', type: 'address' },
      { name: 'actualTrader', type: 'address' },
    ],
  },
  { type: 'error', name: 'InvalidTierThreshold', inputs: [{ name: 'minThreshold', type: 'uint256' }] },
  {
    type: 'error',
    name: 'NullifierQuotaExceeded',
    inputs: [
      { name: 'nullifierHash', type: 'uint256' },
      { name: 'used', type: 'uint256' },
      { name: 'cap', type: 'uint256' },
    ],
  },
  { type: 'error', name: 'InvalidZKProof', inputs: [] },
  {
    type: 'error',
    name: 'SellLockedDuringPrivateWindow',
    inputs: [{ name: 'unlockTimestamp', type: 'uint256' }],
  },
  { type: 'error', name: 'CustomDataNotConfigured', inputs: [] },
  { type: 'error', name: 'TradeNotAllowed', inputs: [] },
  {
    type: 'error',
    name: 'ClubPassAlreadyClaimed',
    inputs: [
      { name: 'clubEpoch', type: 'uint256' },
      { name: 'nullifierHash', type: 'uint256' },
    ],
  },
  { type: 'error', name: 'InvalidClubProof', inputs: [] },
  { type: 'error', name: 'InvalidClubThreshold', inputs: [{ name: 'minThreshold', type: 'uint256' }] },
] as const;

function formatFriendlyError(err: unknown): Error {
  let errorName: string | null = null;
  let errorArgs: readonly unknown[] = [];

  if (err instanceof BaseError) {
    const revertErr = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revertErr instanceof ContractFunctionRevertedError) {
      if (revertErr.data?.errorName) {
        errorName = revertErr.data.errorName;
        errorArgs = revertErr.data.args ?? [];
      } else if (revertErr.raw && revertErr.raw !== '0x') {
        try {
          const decoded = decodeErrorResult({ abi: ALL_CUSTOM_ERRORS_ABI, data: revertErr.raw });
          errorName = decoded.errorName;
          errorArgs = decoded.args ?? [];
        } catch {
          // fall through
        }
      }
    }
  }

  // Fallback hex signature match in raw error message
  const rawMsg = err instanceof Error ? err.message : String(err);
  if (!errorName) {
    const hexMatch = rawMsg.match(/0x[0-9a-fA-F]{8,}/);
    if (hexMatch) {
      try {
        const decoded = decodeErrorResult({
          abi: ALL_CUSTOM_ERRORS_ABI,
          data: hexMatch[0] as Hex,
        });
        errorName = decoded.errorName;
        errorArgs = decoded.args ?? [];
      } catch {
        // ignore
      }
    }
  }

  if (errorName === 'NullifierQuotaExceeded') {
    const used = typeof errorArgs[1] === 'bigint' ? Number(formatEther(errorArgs[1])) : null;
    const cap = typeof errorArgs[2] === 'bigint' ? Number(formatEther(errorArgs[2])) : null;
    if (used !== null && cap !== null) {
      const rem = Math.max(0, cap - used);
      return new Error(
        `Sybil Quota Limit Reached (NullifierQuotaExceeded): This ZK identity already used ${used.toFixed(2)} / ${cap.toFixed(2)} vBNB on this token (remaining cap: ${rem.toFixed(2)} vBNB). Lower your buy amount to <= ${rem.toFixed(2)} vBNB or switch ZK Identity!`
      );
    }
    return new Error(
      'Sybil Quota Limit Reached (NullifierQuotaExceeded): This ZK identity exceeds the per-identity vBNB cap for this token. Lower your buy amount or switch ZK Identity.'
    );
  }
  if (errorName === 'SellLockedDuringPrivateWindow') {
    const ts = typeof errorArgs[0] === 'bigint' ? Number(errorArgs[0]) : null;
    const unlockStr = ts ? new Date(ts * 1000).toLocaleTimeString() : 'Public Phase';
    return new Error(
      `Anti-Dump Sell Lock Active (SellLockedDuringPrivateWindow): Selling unlocks automatically at ${unlockStr} once the Private Window ends.`
    );
  }
  if (errorName === 'InvalidProofRecipient') {
    return new Error(
      'Proof Recipient Mismatch (InvalidProofRecipient): Regenerate your Groth16 proof for your currently connected wallet.'
    );
  }
  if (errorName === 'InvalidZKProof') {
    return new Error(
      'Invalid Groth16 Proof (InvalidZKProof): Regenerate your ZK proof for this exact token and Launch Scope.'
    );
  }
  if (errorName === 'ProofRequired' || errorName === 'MalformedProofPayload') {
    return new Error(
      'ZK Proof Required: Generate your Groth16 Proof first before buying during the Private Window.'
    );
  }
  if (errorName === 'ClubPassAlreadyClaimed') {
    return new Error(
      'ClubPassAlreadyClaimed(): This anonymous identity already claimed a pass for this Epoch. Switch to another Epoch to claim a new pass.'
    );
  }
  if (errorName === 'InvalidClubProof' || errorName === 'InvalidClubThreshold') {
    return new Error(
      `${errorName}(): Regenerate your Anonymous Whale Card for the active wallet & threshold.`
    );
  }
  if (/gas limit too high/i.test(rawMsg)) {
    return new Error(
      'Transaction would revert on-chain (exceeds BSC Testnet gas limit). Check your vBNB balance, remaining tier cap, or regenerate your ZK proof.'
    );
  }
  if (/user rejected|denied transaction/i.test(rawMsg)) {
    return new Error('Transaction rejected in wallet.');
  }
  return err instanceof Error ? err : new Error(rawMsg);
}

/**
 * Runs pre-flight simulation + bounded gas estimation before invoking walletClient.writeContract
 * so reverting transactions decode cleanly BEFORE MetaMask pops up with a broken 28M fallback gas limit.
 */
async function estimateBoundedGas(
  publicClient: ReturnType<typeof createPublicClient>,
  params: {
    account: Address;
    address: Address;
    abi: readonly unknown[];
    functionName: string;
    args?: readonly unknown[];
  },
  fallbackGas: bigint
): Promise<bigint> {
  try {
    await publicClient.simulateContract({
      account: params.account,
      address: params.address,
      abi: params.abi,
      functionName: params.functionName,
      args: params.args,
    } as Parameters<typeof publicClient.simulateContract>[0]);
  } catch (simErr) {
    throw formatFriendlyError(simErr);
  }

  try {
    const est = await publicClient.estimateContractGas({
      account: params.account,
      address: params.address,
      abi: params.abi,
      functionName: params.functionName,
      args: params.args,
    } as Parameters<typeof publicClient.estimateContractGas>[0]);
    const buffered = (est * 125n) / 100n;
    return buffered > MAX_SAFE_TX_GAS ? MAX_SAFE_TX_GAS : buffered;
  } catch {
    return fallbackGas;
  }
}

const STRICT_DECIMAL_RE = /^\d+(\.\d{1,18})?$/;

function parsePositiveEther(raw: string, label: string): bigint {
  const cleaned = raw.trim();
  if (!STRICT_DECIMAL_RE.test(cleaned)) {
    throw new Error(`${label} must be a valid positive decimal number.`);
  }
  const wei = parseEther(cleaned);
  if (wei <= 0n) {
    throw new Error(`${label} must be greater than zero.`);
  }
  return wei;
}

export const VBNB_ABI = [
  {
    type: 'function',
    name: 'claimFaucet',
    inputs: [],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'approve',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'allowance',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'balanceOf',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
] as const;

export const LAUNCH_HUB_ABI = [
  {
    type: 'event',
    name: 'PrivateLaunchCreated',
    inputs: [
      { name: 'token', type: 'address', indexed: true },
      { name: 'name', type: 'string', indexed: false },
      { name: 'symbol', type: 'string', indexed: false },
      { name: 'creator', type: 'address', indexed: true },
      { name: 'tradeModule', type: 'address', indexed: false },
      { name: 'customData', type: 'address', indexed: false },
      { name: 'launchScope', type: 'uint256', indexed: false },
      { name: 'privateWindowEnd', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'function',
    name: 'createPrivateLaunch',
    inputs: [
      { name: 'name', type: 'string' },
      { name: 'symbol', type: 'string' },
      { name: 'saleAmount', type: 'uint256' },
      { name: 'privateWindowDuration', type: 'uint256' },
      { name: 'merkleRoot', type: 'uint256' },
      { name: 'launchScope', type: 'uint256' },
      { name: 'tierThresholds', type: 'uint256[3]' },
      { name: 'tierCaps', type: 'uint256[3]' },
      { name: 'tierFeesBps', type: 'uint16[3]' },
      { name: 'publicFeeBps', type: 'uint16' },
      { name: 'lockSellInPrivate', type: 'bool' },
    ],
    outputs: [
      { name: 'tokenAddr', type: 'address' },
      { name: 'tradeAddr', type: 'address' },
      { name: 'customDataAddr', type: 'address' },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'buy',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'maxPayAmount', type: 'uint256' },
      { name: 'options', type: 'uint256' },
      { name: 'proof', type: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'payable',
  },
  {
    type: 'function',
    name: 'sell',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'minReceiveAmount', type: 'uint256' },
      { name: 'options', type: 'uint256' },
      { name: 'proof', type: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  ...ALL_CUSTOM_ERRORS_ABI,
] as const;

export const CUSTOM_DATA_ABI = [
  {
    type: 'error',
    name: 'ClubPassAlreadyClaimed',
    inputs: [
      { name: 'clubEpoch', type: 'uint256' },
      { name: 'nullifierHash', type: 'uint256' },
    ],
  },
  { type: 'error', name: 'InvalidClubProof', inputs: [] },
  {
    type: 'error',
    name: 'InvalidClubThreshold',
    inputs: [{ name: 'minThreshold', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'claimAnonymousClubPass',
    inputs: [
      { name: 'pA', type: 'uint256[2]' },
      { name: 'pB', type: 'uint256[2][2]' },
      { name: 'pC', type: 'uint256[2]' },
      { name: 'nullifierHash', type: 'uint256' },
      { name: 'minThreshold', type: 'uint256' },
      { name: 'clubEpoch', type: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const;

export async function ensureBscTestnetWallet(): Promise<{
  account: Address;
  walletClient: ReturnType<typeof createWalletClient>;
  publicClient: ReturnType<typeof createPublicClient>;
}> {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('No EVM wallet (MetaMask / Rabby) detected in browser.');
  }

  const accounts = (await window.ethereum.request({
    method: 'eth_requestAccounts',
  })) as Address[];
  const account = accounts[0];
  if (!account) throw new Error('Wallet connection rejected.');

  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x61' }],
    });
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: '0x61',
            chainName: 'BNB Smart Chain Testnet',
            nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
            rpcUrls: ['https://bsc-testnet-rpc.publicnode.com'],
            blockExplorerUrls: ['https://testnet.bscscan.com'],
          },
        ],
      });
    } else {
      throw new Error('Please switch your wallet to BNB Smart Chain Testnet (Chain ID 97).');
    }
  }

  const activeChain = String(
    await window.ethereum.request({ method: 'eth_chainId' })
  ).toLowerCase();
  if (activeChain !== '0x61') {
    throw new Error(`Wrong network (${activeChain}). Please switch to BSC Testnet (0x61).`);
  }

  const walletClient = createWalletClient({
    account,
    chain: bscTestnet,
    transport: custom(window.ethereum),
  });
  const publicClient = createPublicClient({
    chain: bscTestnet,
    transport: custom(window.ethereum),
  });

  return { account, walletClient, publicClient };
}

export async function claimVbnbFaucetOnChain(): Promise<{ hash: Hex; balanceAfter: string }> {
  if (!DEPLOYED.deployed || !DEPLOYED.contracts.quoteTokenVBNB) {
    throw new Error('BSC Testnet contracts not deployed yet.');
  }
  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();
  const gas = await estimateBoundedGas(
    publicClient,
    {
      account,
      address: DEPLOYED.contracts.quoteTokenVBNB as Address,
      abi: VBNB_ABI,
      functionName: 'claimFaucet',
    },
    180_000n
  );
  const hash = await walletClient.writeContract({
    account,
    chain: bscTestnet,
    address: DEPLOYED.contracts.quoteTokenVBNB as Address,
    abi: VBNB_ABI,
    functionName: 'claimFaucet',
    gas,
  });
  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    timeout: 60_000,
    pollingInterval: 1_500,
  });
  if (receipt.status !== 'success') {
    throw new Error('Faucet claim reverted on BSC Testnet.');
  }
  const bal = await publicClient.readContract({
    address: DEPLOYED.contracts.quoteTokenVBNB as Address,
    abi: VBNB_ABI,
    functionName: 'balanceOf',
    args: [account],
  });
  return { hash, balanceAfter: Number(formatEther(bal)).toFixed(2) };
}

export async function executePrivateBuyOnChain(params: {
  tokenAddress: Address;
  quoteAmountVbnb: string;
  encodedProof: Hex;
  expectedRecipient?: Address;
}): Promise<{ approveHash: Hex | null; buyHash: Hex }> {
  if (!DEPLOYED.deployed || !DEPLOYED.contracts.quoteTokenVBNB || !DEPLOYED.contracts.launchHub) {
    throw new Error('BSC Testnet contracts not deployed yet.');
  }
  const quoteWei = parsePositiveEther(params.quoteAmountVbnb, 'Buy amount (vBNB)');
  const tokenAmount = quoteWei * 1000n;
  // Allow up to 10% max fee buffer (matching MAX_FEE_BPS = 1000) so high-fee launches don't false-slip
  const maxPay = (quoteWei * 110n) / 100n;

  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();

  if (
    params.expectedRecipient &&
    params.expectedRecipient.toLowerCase() !== account.toLowerCase()
  ) {
    throw new Error(
      `Active wallet (${account.slice(0, 8)}...) does not match the Groth16 proof recipient (${params.expectedRecipient.slice(0, 8)}...). Regenerate your ZK proof.`
    );
  }

  const currentVbnbBal = await publicClient.readContract({
    address: DEPLOYED.contracts.quoteTokenVBNB as Address,
    abi: VBNB_ABI,
    functionName: 'balanceOf',
    args: [account],
  });
  if (currentVbnbBal < quoteWei) {
    throw new Error(
      `Insufficient vBNB balance (${Number(formatEther(currentVbnbBal)).toFixed(2)} vBNB available, need ~${Number(formatEther(quoteWei)).toFixed(2)} vBNB). Click "Claim +100 vBNB" first!`
    );
  }

  const currentAllowance = await publicClient.readContract({
    address: DEPLOYED.contracts.quoteTokenVBNB as Address,
    abi: VBNB_ABI,
    functionName: 'allowance',
    args: [account, DEPLOYED.contracts.launchHub as Address],
  });

  let approveHash: Hex | null = null;
  if (currentAllowance < maxPay) {
    const approveGas = await estimateBoundedGas(
      publicClient,
      {
        account,
        address: DEPLOYED.contracts.quoteTokenVBNB as Address,
        abi: VBNB_ABI,
        functionName: 'approve',
        args: [DEPLOYED.contracts.launchHub as Address, maxPay],
      },
      120_000n
    );
    approveHash = await walletClient.writeContract({
      account,
      chain: bscTestnet,
      address: DEPLOYED.contracts.quoteTokenVBNB as Address,
      abi: VBNB_ABI,
      functionName: 'approve',
      args: [DEPLOYED.contracts.launchHub as Address, maxPay],
      gas: approveGas,
    });
    const appReceipt = await publicClient.waitForTransactionReceipt({
      hash: approveHash,
      timeout: 60_000,
      pollingInterval: 1_500,
    });
    if (appReceipt.status !== 'success') {
      throw new Error('vBNB approval transaction reverted on BSC Testnet.');
    }
  }

  // Pre-flight simulate + bound gas so Sybil quota / proof reverts show human-readable errors
  // BEFORE MetaMask opens (and never hit BSC's 16.77M EIP-7825 gas limit cap!)
  const buyGas = await estimateBoundedGas(
    publicClient,
    {
      account,
      address: DEPLOYED.contracts.launchHub as Address,
      abi: LAUNCH_HUB_ABI,
      functionName: 'buy',
      args: [params.tokenAddress, tokenAmount, maxPay, 0n, params.encodedProof],
    },
    900_000n
  );

  let buyHash: Hex;
  try {
    buyHash = await walletClient.writeContract({
      account,
      chain: bscTestnet,
      address: DEPLOYED.contracts.launchHub as Address,
      abi: LAUNCH_HUB_ABI,
      functionName: 'buy',
      args: [params.tokenAddress, tokenAmount, maxPay, 0n, params.encodedProof],
      gas: buyGas,
    });
  } catch (err) {
    throw formatFriendlyError(err);
  }
  const buyReceipt = await publicClient.waitForTransactionReceipt({
    hash: buyHash,
    timeout: 60_000,
    pollingInterval: 1_500,
  });
  if (buyReceipt.status !== 'success') {
    throw new Error(
      'Buy transaction reverted on-chain (check tier cap, vBNB balance, or ZK proof validity).'
    );
  }

  return { approveHash, buyHash };
}

export async function executePublicSellOnChain(params: {
  tokenAddress: Address;
  tokenAmountHuman: string;
}): Promise<{ approveHash: Hex | null; sellHash: Hex }> {
  if (!DEPLOYED.deployed || !DEPLOYED.contracts.launchHub) {
    throw new Error('BSC Testnet contracts not deployed yet.');
  }
  const amountWei = parsePositiveEther(params.tokenAmountHuman, 'Sell token amount');
  const expectedQuoteWei = amountWei / 1000n;
  if (expectedQuoteWei <= 0n) {
    throw new Error('Sell amount is too small (quote payout rounds to 0).');
  }
  // Enforce 5% slippage floor (never 0n!)
  const minReceiveAmount = (expectedQuoteWei * 95n) / 100n;

  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();

  const currentAllowance = await publicClient.readContract({
    address: params.tokenAddress,
    abi: VBNB_ABI,
    functionName: 'allowance',
    args: [account, DEPLOYED.contracts.launchHub as Address],
  });

  let approveHash: Hex | null = null;
  if (currentAllowance < amountWei) {
    const approveGas = await estimateBoundedGas(
      publicClient,
      {
        account,
        address: params.tokenAddress,
        abi: VBNB_ABI,
        functionName: 'approve',
        args: [DEPLOYED.contracts.launchHub as Address, amountWei],
      },
      120_000n
    );
    approveHash = await walletClient.writeContract({
      account,
      chain: bscTestnet,
      address: params.tokenAddress,
      abi: VBNB_ABI,
      functionName: 'approve',
      args: [DEPLOYED.contracts.launchHub as Address, amountWei],
      gas: approveGas,
    });
    const appReceipt = await publicClient.waitForTransactionReceipt({
      hash: approveHash,
      timeout: 60_000,
      pollingInterval: 1_500,
    });
    if (appReceipt.status !== 'success') {
      throw new Error('Token approval reverted on BSC Testnet.');
    }
  }

  const sellGas = await estimateBoundedGas(
    publicClient,
    {
      account,
      address: DEPLOYED.contracts.launchHub as Address,
      abi: LAUNCH_HUB_ABI,
      functionName: 'sell',
      args: [params.tokenAddress, amountWei, minReceiveAmount, 0n, '0x'],
    },
    600_000n
  );

  let sellHash: Hex;
  try {
    sellHash = await walletClient.writeContract({
      account,
      chain: bscTestnet,
      address: DEPLOYED.contracts.launchHub as Address,
      abi: LAUNCH_HUB_ABI,
      functionName: 'sell',
      args: [params.tokenAddress, amountWei, minReceiveAmount, 0n, '0x'],
      gas: sellGas,
    });
  } catch (err) {
    throw formatFriendlyError(err);
  }
  const sellReceipt = await publicClient.waitForTransactionReceipt({
    hash: sellHash,
    timeout: 60_000,
    pollingInterval: 1_500,
  });
  if (sellReceipt.status !== 'success') {
    throw new Error('Sell transaction reverted on-chain (check balance or private window lock).');
  }

  return { approveHash, sellHash };
}

export async function createPrivateLaunchOnChain(params: {
  name: string;
  symbol: string;
  saleTokens: string;
  windowMinutes: number;
  merkleRoot: string;
  launchScope: string;
  tierCapsVbnb: [string, string, string];
  tierFeesBps: [number, number, number];
}): Promise<{ txHash: Hex; deployedTokenAddress: Address | null }> {
  if (!DEPLOYED.deployed || !DEPLOYED.contracts.launchHub) {
    throw new Error('BSC Testnet contracts not deployed yet.');
  }
  const saleWei = parsePositiveEther(params.saleTokens, 'Sale supply');
  const cap0 = parsePositiveEther(params.tierCapsVbnb[0], 'Tier 1 cap');
  const cap1 = parsePositiveEther(params.tierCapsVbnb[1], 'Tier 2 cap');
  const cap2 = parsePositiveEther(params.tierCapsVbnb[2], 'Tier 3 cap');
  if (!Number.isFinite(params.windowMinutes) || params.windowMinutes < 5) {
    throw new Error('Private window must be an integer >= 5 minutes.');
  }
  const windowSec = BigInt(Math.round(params.windowMinutes) * 60);

  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();
  const launchArgs = [
    params.name,
    params.symbol,
    saleWei,
    windowSec,
    BigInt(params.merkleRoot),
    BigInt(params.launchScope),
    [100n, 1000n, 10000n],
    [cap0, cap1, cap2],
    params.tierFeesBps,
    100,
    true,
  ] as const;
  const createGas = await estimateBoundedGas(
    publicClient,
    {
      account,
      address: DEPLOYED.contracts.launchHub as Address,
      abi: LAUNCH_HUB_ABI,
      functionName: 'createPrivateLaunch',
      args: launchArgs,
    },
    3_500_000n
  );
  let txHash: Hex;
  try {
    txHash = await walletClient.writeContract({
      account,
      chain: bscTestnet,
      address: DEPLOYED.contracts.launchHub as Address,
      abi: LAUNCH_HUB_ABI,
      functionName: 'createPrivateLaunch',
      args: launchArgs,
      gas: createGas,
    });
  } catch (err) {
    throw formatFriendlyError(err);
  }
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    timeout: 60_000,
    pollingInterval: 1_500,
  });
  if (receipt.status !== 'success') {
    throw new Error('createPrivateLaunch transaction reverted on BSC Testnet.');
  }

  let deployedTokenAddress: Address | null = null;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== DEPLOYED.contracts.launchHub.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({
        abi: LAUNCH_HUB_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName === 'PrivateLaunchCreated') {
        deployedTokenAddress = decoded.args.token;
        break;
      }
    } catch {
      // ignore non-matching logs
    }
  }
  return { txHash, deployedTokenAddress };
}

export async function claimAnonymousClubPassOnChain(params: {
  pA: [string, string];
  pB: [[string, string], [string, string]];
  pC: [string, string];
  nullifierHash: string;
  minThreshold: number;
  clubEpoch: string;
  boundRecipient: Address;
}): Promise<{ txHash: Hex }> {
  if (!DEPLOYED.deployed || !DEPLOYED.contracts.flagshipCustomData) {
    throw new Error('BSC Testnet ZKPrivacyCustomData contract not deployed.');
  }
  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();
  if (account.toLowerCase() !== params.boundRecipient.toLowerCase()) {
    throw new Error(
      `Connected wallet (${account.slice(0, 8)}...) does not match proof Fresh Wallet (${params.boundRecipient.slice(0, 8)}...). Click "Use Connected Wallet" and regenerate the card.`
    );
  }
  const clubArgs = [
    [BigInt(params.pA[0]), BigInt(params.pA[1])],
    [
      [BigInt(params.pB[0][0]), BigInt(params.pB[0][1])],
      [BigInt(params.pB[1][0]), BigInt(params.pB[1][1])],
    ],
    [BigInt(params.pC[0]), BigInt(params.pC[1])],
    BigInt(params.nullifierHash),
    BigInt(params.minThreshold),
    BigInt(params.clubEpoch),
  ] as const;
  const clubGas = await estimateBoundedGas(
    publicClient,
    {
      account,
      address: DEPLOYED.contracts.flagshipCustomData as Address,
      abi: CUSTOM_DATA_ABI,
      functionName: 'claimAnonymousClubPass',
      args: clubArgs,
    },
    700_000n
  );
  let txHash: Hex;
  try {
    txHash = await walletClient.writeContract({
      account,
      chain: bscTestnet,
      address: DEPLOYED.contracts.flagshipCustomData as Address,
      abi: CUSTOM_DATA_ABI,
      functionName: 'claimAnonymousClubPass',
      args: clubArgs,
      gas: clubGas,
    });
  } catch (err) {
    throw formatFriendlyError(err);
  }
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    timeout: 60_000,
    pollingInterval: 1_500,
  });
  if (receipt.status !== 'success') {
    throw new Error('On-chain club pass claim reverted (epoch already claimed or invalid proof).');
  }
  return { txHash };
}
