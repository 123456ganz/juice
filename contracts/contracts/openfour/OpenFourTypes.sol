// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @notice OpenFour canonical shared types aligned with four-meme-community/openfour-docs.
 */
struct ParamDescriptor {
    string name;
    string abiType;
    uint8 decimals;
    bool optional;
    string title;
    string defaultValue;
    string hint;
    string minValue;
    string maxValue;
}

struct ModuleEncodeSchema {
    string kind; // "curve" | "trade" | "migrate" | "customData"
    uint8 version;
    ParamDescriptor[] params;
}

library OpenFourTypes {
    error TradeNotAllowed();

    uint8 internal constant CREATION_TAGS_SCHEMA_V1 = 1;
    uint256 internal constant TRADE_OPTION_RECEIVE_WRAPPED_NATIVE = 1 << 0;
    uint256 internal constant TRADE_OPTION_ZAP_NATIVE = 1 << 1;

    enum Phase {
        Created,
        Trading,
        MigratePending,
        Migrated,
        Terminal,
        SoldOut
    }

    struct TokenInitParams {
        string name;
        string symbol;
        string tokenUri;
        uint256 maxSupply;
        uint256 saleAmount;
        uint256 raiseAmount;
        address quoteAsset;
        bytes32 tokenSalt;
        bytes tokenParams;
        bytes vaultParams;
        bytes curveParams;
        bytes tradeParams;
        bytes migrateParams;
        bytes customDataParams;
    }

    struct RuntimeConfig {
        uint32 version;
        address creator;
        uint256 presetId;
        address token;
        string name;
        string symbol;
        uint256 maxSupply;
        uint256 saleAmount;
        uint256 raiseAmount;
        address quoteAsset;
        address vault;
        address curveModule;
        address tradeModule;
        address migrateModule;
        address tokenModule;
        address customData;
        uint256 createBlock;
        bool exists;
        bool paused;
        bool antiSniperEnabled;
    }

    struct FeeTier {
        address recipient;
        uint16 bps;
    }

    struct TradeContext {
        address token;
        address trader;
        uint256 amount;
        bool isBuy;
        uint256 timestamp;
        uint256 blockNumber;
        uint256 remainingForSale;
        uint256 totalRaised;
        uint256 curveQuote;
        bytes proof;
    }

    struct TradeResult {
        bool allowed;
        uint256 minAmount;
        uint256 maxAmount;
        FeeTier[] fees;
        bytes revertData;
    }

    struct TradeHookContext {
        address token;
        address trader;
        uint256 requestedAmount;
        uint256 executedAmount;
        bool isBuy;
        uint256 timestamp;
        uint256 blockNumber;
        uint256 curveQuote;
        uint256 traderQuote;
        bytes proof;
    }

    struct MigrateHookContext {
        address vault;
        address token;
        address quoteAsset;
        address creator;
        uint256 totalRaised;
        uint256 remainingForSale;
        uint256 timestamp;
    }
}
