require('@nomicfoundation/hardhat-toolbox');
const fs = require('fs');
const path = require('path');

function loadTestnetPrivateKey() {
  if (process.env.DEPLOYER_PRIVATE_KEY) {
    return [process.env.DEPLOYER_PRIVATE_KEY];
  }
  const externalWalletPath = path.resolve(
    __dirname,
    '../..',
    'veilfour-testnet-wallet',
    'bsc-testnet-deployer.json'
  );
  if (fs.existsSync(externalWalletPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(externalWalletPath, 'utf8'));
      if (parsed.privateKey) return [parsed.privateKey];
    } catch {
      // Ignore malformed file
    }
  }
  return [];
}

const FORK_CHAIN = (process.env.FORK_CHAIN || '').toLowerCase();

const BSC_CHAINS_HISTORY = {
  56: {
    hardforkHistory: {
      london: 0,
      shanghai: 1,
      cancun: 2,
    },
  },
  97: {
    hardforkHistory: {
      london: 0,
      shanghai: 1,
      cancun: 2,
    },
  },
};

function buildHardhatNetworkConfig() {
  if (FORK_CHAIN === 'bsc' || FORK_CHAIN === 'mainnet') {
    const forkUrl = process.env.BSC_MAINNET_RPC || 'https://bsc-rpc.publicnode.com';
    const forkBlock = process.env.BSC_MAINNET_FORK_BLOCK
      ? Number(process.env.BSC_MAINNET_FORK_BLOCK)
      : undefined;
    return {
      chainId: 56,
      hardfork: 'cancun',
      chains: BSC_CHAINS_HISTORY,
      forking: {
        url: forkUrl,
        ...(forkBlock ? { blockNumber: forkBlock } : {}),
      },
    };
  }
  if (FORK_CHAIN === 'bsctest' || FORK_CHAIN === 'testnet') {
    const forkUrl = process.env.BSC_TESTNET_RPC || 'https://bsc-testnet-rpc.publicnode.com';
    const forkBlock = process.env.BSC_TESTNET_FORK_BLOCK
      ? Number(process.env.BSC_TESTNET_FORK_BLOCK)
      : undefined;
    return {
      chainId: 97,
      hardfork: 'cancun',
      chains: BSC_CHAINS_HISTORY,
      forking: {
        url: forkUrl,
        ...(forkBlock ? { blockNumber: forkBlock } : {}),
      },
    };
  }
  return {
    chainId: 31337,
  };
}

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.24',
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true,
    },
  },
  mocha: {
    timeout: 180000,
  },
  networks: {
    hardhat: buildHardhatNetworkConfig(),
    bscTestnet: {
      url: process.env.BSC_TESTNET_RPC || 'https://bsc-testnet-rpc.publicnode.com',
      chainId: 97,
      gasPrice: process.env.BSC_TESTNET_GAS_PRICE
        ? Number(process.env.BSC_TESTNET_GAS_PRICE)
        : 150000000,
      accounts: loadTestnetPrivateKey(),
    },
  },
};
