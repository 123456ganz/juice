'use client';

import {
  createWalletClient,
  custom,
  parseEther,
  formatEther,
  type Hex,
  type Address,
  createPublicClient,
} from 'viem';
import { bscTestnet } from 'viem/chains';
import deployedData from './deployedContracts.json';

export const DEPLOYED = deployedData;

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
] as const;

export const CUSTOM_DATA_ABI = [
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

  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x61' }],
    });
  } catch {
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
  }

  const accounts = (await window.ethereum.request({
    method: 'eth_requestAccounts',
  })) as Address[];
  const account = accounts[0];
  if (!account) throw new Error('Wallet connection rejected.');

  const walletClient = createWalletClient({
    account,
    chain: bscTestnet,
    transport: custom(window.ethereum),
  });
  // Use custom(window.ethereum) instead of direct browser http() so Nym CSP & LeakGuard never block receipts!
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
  const hash = await walletClient.writeContract({
    account,
    chain: bscTestnet,
    address: DEPLOYED.contracts.quoteTokenVBNB as Address,
    abi: VBNB_ABI,
    functionName: 'claimFaucet',
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000, pollingInterval: 1_500 });
  if (receipt.status === 'reverted') {
    throw new Error('Transaction reverted on BSC Testnet.');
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
}): Promise<{ approveHash: Hex; buyHash: Hex }> {
  if (!DEPLOYED.deployed || !DEPLOYED.contracts.quoteTokenVBNB || !DEPLOYED.contracts.launchHub) {
    throw new Error('BSC Testnet contracts not deployed yet.');
  }
  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();

  const quoteWei = parseEther(params.quoteAmountVbnb);
  const tokenAmount = quoteWei * 1000n;
  const maxPay = (quoteWei * 105n) / 100n;

  const currentAllowance = await publicClient.readContract({
    address: DEPLOYED.contracts.quoteTokenVBNB as Address,
    abi: VBNB_ABI,
    functionName: 'allowance',
    args: [account, DEPLOYED.contracts.launchHub as Address],
  });

  let approveHash: Hex = '0x0000000000000000000000000000000000000000000000000000000000000000';
  if (currentAllowance < maxPay) {
    approveHash = await walletClient.writeContract({
      account,
      chain: bscTestnet,
      address: DEPLOYED.contracts.quoteTokenVBNB as Address,
      abi: VBNB_ABI,
      functionName: 'approve',
      args: [DEPLOYED.contracts.launchHub as Address, maxPay],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash, timeout: 60_000, pollingInterval: 1_500 });
  }

  const buyHash = await walletClient.writeContract({
    account,
    chain: bscTestnet,
    address: DEPLOYED.contracts.launchHub as Address,
    abi: LAUNCH_HUB_ABI,
    functionName: 'buy',
    args: [params.tokenAddress, tokenAmount, maxPay, 0n, params.encodedProof],
  });
  await publicClient.waitForTransactionReceipt({ hash: buyHash, timeout: 60_000, pollingInterval: 1_500 });

  return { approveHash, buyHash };
}

export async function executePublicSellOnChain(params: {
  tokenAddress: Address;
  tokenAmountHuman: string;
}): Promise<{ approveHash: Hex; sellHash: Hex }> {
  if (!DEPLOYED.deployed || !DEPLOYED.contracts.launchHub) {
    throw new Error('BSC Testnet contracts not deployed yet.');
  }
  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();
  const amountWei = parseEther(params.tokenAmountHuman);

  const approveHash = await walletClient.writeContract({
    account,
    chain: bscTestnet,
    address: params.tokenAddress,
    abi: VBNB_ABI,
    functionName: 'approve',
    args: [DEPLOYED.contracts.launchHub as Address, amountWei],
  });
  await publicClient.waitForTransactionReceipt({ hash: approveHash, timeout: 60_000, pollingInterval: 1_500 });

  const sellHash = await walletClient.writeContract({
    account,
    chain: bscTestnet,
    address: DEPLOYED.contracts.launchHub as Address,
    abi: LAUNCH_HUB_ABI,
    functionName: 'sell',
    args: [params.tokenAddress, amountWei, 0n, 0n, '0x'],
  });
  await publicClient.waitForTransactionReceipt({ hash: sellHash, timeout: 60_000, pollingInterval: 1_500 });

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
  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();
  const txHash = await walletClient.writeContract({
    account,
    chain: bscTestnet,
    address: DEPLOYED.contracts.launchHub as Address,
    abi: LAUNCH_HUB_ABI,
    functionName: 'createPrivateLaunch',
    args: [
      params.name,
      params.symbol,
      parseEther(params.saleTokens),
      BigInt(params.windowMinutes * 60),
      BigInt(params.merkleRoot),
      BigInt(params.launchScope),
      [100n, 1000n, 10000n],
      [
        parseEther(params.tierCapsVbnb[0]),
        parseEther(params.tierCapsVbnb[1]),
        parseEther(params.tierCapsVbnb[2]),
      ],
      params.tierFeesBps,
      100,
      true,
    ],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 60_000, pollingInterval: 1_500 });
  let deployedTokenAddress: Address | null = null;
  for (const log of receipt.logs) {
    if (
      log.address.toLowerCase() === DEPLOYED.contracts.launchHub.toLowerCase() &&
      log.topics.length >= 2 &&
      log.topics[1]
    ) {
      deployedTokenAddress = `0x${log.topics[1].slice(26)}` as Address;
      break;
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
}): Promise<{ txHash: Hex }> {
  if (!DEPLOYED.deployed || !DEPLOYED.contracts.flagshipCustomData) {
    throw new Error('BSC Testnet ZKPrivacyCustomData contract not deployed.');
  }
  const { account, walletClient, publicClient } = await ensureBscTestnetWallet();
  const txHash = await walletClient.writeContract({
    account,
    chain: bscTestnet,
    address: DEPLOYED.contracts.flagshipCustomData as Address,
    abi: CUSTOM_DATA_ABI,
    functionName: 'claimAnonymousClubPass',
    args: [
      [BigInt(params.pA[0]), BigInt(params.pA[1])],
      [
        [BigInt(params.pB[0][0]), BigInt(params.pB[0][1])],
        [BigInt(params.pB[1][0]), BigInt(params.pB[1][1])],
      ],
      [BigInt(params.pC[0]), BigInt(params.pC[1])],
      BigInt(params.nullifierHash),
      BigInt(params.minThreshold),
      BigInt(params.clubEpoch),
    ],
  });
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    timeout: 60_000,
    pollingInterval: 1_500,
  });
  if (receipt.status === 'reverted') {
    throw new Error('On-chain claim reverted (check recipient binding or replay epoch).');
  }
  return { txHash };
}
