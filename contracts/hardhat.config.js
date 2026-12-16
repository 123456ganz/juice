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
  networks: {
    hardhat: {
      chainId: 31337,
    },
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
