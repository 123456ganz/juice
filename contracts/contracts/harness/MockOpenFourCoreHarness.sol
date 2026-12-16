// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {OpenFourTypes} from "../openfour/OpenFourTypes.sol";
import {
    IOpenFourCore,
    IOpenFourTradeModule,
    IOpenFourCustomDataModule
} from "../openfour/IOpenFourInterfaces.sol";

/**
 * @title MockOpenFourCoreHarness
 * @notice Faithful local OpenFourCore execution simulator implementing the exact
 *         Buy/Sell/afterHook call flow from four-meme-community/openfour-docs:
 *           1) tradeModule.evaluate(TradeContext) -> revert with result.revertData if !allowed
 *           2) collect quote & distribute FeeTier[]
 *           3) customData.afterHook(TradeHookContext)
 *           4) emit TradeExecuted
 *
 * Clearly labelled as a local test/simulation harness. For live OpenFour testnet runs,
 * deploy ZKPrivacyTradeModule & ZKPrivacyCustomData into an openfour-docs fork Registry.
 */
contract MockOpenFourCoreHarness is IOpenFourCore {
    uint256 public constant PRICE_PER_TOKEN = 1e15; // 0.001 BNB per synthetic token unit (1e18 scale)

    mapping(address => OpenFourTypes.RuntimeConfig) private _configs;
    mapping(address => uint256) public remainingForSale;
    mapping(address => uint256) public totalRaised;
    mapping(address => mapping(address => uint256)) public syntheticBalances;

    event TokenRegistered(address indexed token, address indexed tradeModule, address indexed customData);
    event TradeExecuted(
        address indexed token,
        address indexed trader,
        bool isBuy,
        uint256 amount,
        uint256 curveQuote,
        uint256 totalFee
    );

    event ModuleCloned(address indexed impl, address indexed clone);

    function cloneModule(address impl) external returns (address cloned) {
        cloned = Clones.clone(impl);
        emit ModuleCloned(impl, cloned);
    }

    function registerSyntheticLaunch(
        address token,
        string calldata name,
        string calldata symbol,
        uint256 saleAmount,
        address tradeModule,
        address customData
    ) external {
        require(!_configs[token].exists, "AlreadyRegistered");
        _configs[token] = OpenFourTypes.RuntimeConfig({
            version: 1,
            creator: msg.sender,
            presetId: 9001,
            token: token,
            name: name,
            symbol: symbol,
            maxSupply: saleAmount,
            saleAmount: saleAmount,
            raiseAmount: (saleAmount * PRICE_PER_TOKEN) / 1e18,
            quoteAsset: address(0),
            vault: address(this),
            curveModule: address(this),
            tradeModule: tradeModule,
            migrateModule: address(this),
            tokenModule: address(this),
            customData: customData,
            createBlock: block.number,
            exists: true,
            paused: false,
            antiSniperEnabled: true
        });
        remainingForSale[token] = saleAmount;
        emit TokenRegistered(token, tradeModule, customData);
    }

    function tokens(address token_) external view override returns (OpenFourTypes.RuntimeConfig memory) {
        return _configs[token_];
    }

    function buy(
        address token,
        uint256 amount,
        uint256 maxPayAmount,
        uint256 /* options */,
        bytes calldata proof
    ) external payable override {
        OpenFourTypes.RuntimeConfig memory cfg = _configs[token];
        require(cfg.exists && !cfg.paused, "InvalidToken");
        require(amount > 0 && amount <= remainingForSale[token], "InvalidAmount");

        uint256 curveQuote = (amount * PRICE_PER_TOKEN) / 1e18;
        require(curveQuote > 0, "QuoteTooSmall");

        OpenFourTypes.TradeContext memory tCtx = OpenFourTypes.TradeContext({
            token: token,
            trader: msg.sender,
            amount: amount,
            isBuy: true,
            timestamp: block.timestamp,
            blockNumber: block.number,
            remainingForSale: remainingForSale[token],
            totalRaised: totalRaised[token],
            curveQuote: curveQuote,
            proof: proof
        });

        OpenFourTypes.TradeResult memory res = IOpenFourTradeModule(cfg.tradeModule).evaluate(tCtx);
        if (!res.allowed) {
            bytes memory err = res.revertData;
            if (err.length > 0) {
                assembly {
                    revert(add(err, 32), mload(err))
                }
            }
            revert OpenFourTypes.TradeNotAllowed();
        }

        uint256 totalFee = 0;
        for (uint256 i = 0; i < res.fees.length; i++) {
            uint256 fee = (curveQuote * res.fees[i].bps) / 10_000;
            totalFee += fee;
        }
        uint256 totalPay = curveQuote + totalFee;
        require(totalPay <= maxPayAmount && msg.value >= totalPay, "InsufficientPayment");

        remainingForSale[token] -= amount;
        totalRaised[token] += curveQuote;
        syntheticBalances[token][msg.sender] += amount;

        if (cfg.customData != address(0)) {
            IOpenFourCustomDataModule(cfg.customData).afterHook(
                OpenFourTypes.TradeHookContext({
                    token: token,
                    trader: msg.sender,
                    requestedAmount: amount,
                    executedAmount: amount,
                    isBuy: true,
                    timestamp: block.timestamp,
                    blockNumber: block.number,
                    curveQuote: curveQuote,
                    traderQuote: totalPay,
                    proof: proof
                })
            );
        }

        // Refund excess native BNB if sent
        if (msg.value > totalPay) {
            (bool ok, ) = msg.sender.call{value: msg.value - totalPay}("");
            require(ok, "RefundFailed");
        }

        emit TradeExecuted(token, msg.sender, true, amount, curveQuote, totalFee);
    }

    function sell(
        address token,
        uint256 amount,
        uint256 minReceiveAmount,
        uint256 /* options */,
        bytes calldata proof
    ) external override {
        OpenFourTypes.RuntimeConfig memory cfg = _configs[token];
        require(cfg.exists && !cfg.paused, "InvalidToken");
        require(amount > 0 && syntheticBalances[token][msg.sender] >= amount, "InsufficientBalance");

        uint256 curveQuote = (amount * PRICE_PER_TOKEN) / 1e18;

        OpenFourTypes.TradeContext memory tCtx = OpenFourTypes.TradeContext({
            token: token,
            trader: msg.sender,
            amount: amount,
            isBuy: false,
            timestamp: block.timestamp,
            blockNumber: block.number,
            remainingForSale: remainingForSale[token],
            totalRaised: totalRaised[token],
            curveQuote: curveQuote,
            proof: proof
        });

        OpenFourTypes.TradeResult memory res = IOpenFourTradeModule(cfg.tradeModule).evaluate(tCtx);
        if (!res.allowed) {
            bytes memory err = res.revertData;
            if (err.length > 0) {
                assembly {
                    revert(add(err, 32), mload(err))
                }
            }
            revert OpenFourTypes.TradeNotAllowed();
        }

        uint256 totalFee = 0;
        for (uint256 i = 0; i < res.fees.length; i++) {
            totalFee += (curveQuote * res.fees[i].bps) / 10_000;
        }
        uint256 payout = curveQuote - totalFee;
        require(payout >= minReceiveAmount, "SlippageExceeded");

        syntheticBalances[token][msg.sender] -= amount;
        remainingForSale[token] += amount;
        totalRaised[token] -= curveQuote;

        if (cfg.customData != address(0)) {
            IOpenFourCustomDataModule(cfg.customData).afterHook(
                OpenFourTypes.TradeHookContext({
                    token: token,
                    trader: msg.sender,
                    requestedAmount: amount,
                    executedAmount: amount,
                    isBuy: false,
                    timestamp: block.timestamp,
                    blockNumber: block.number,
                    curveQuote: curveQuote,
                    traderQuote: payout,
                    proof: proof
                })
            );
        }

        (bool ok, ) = msg.sender.call{value: payout}("");
        require(ok, "PayoutFailed");

        emit TradeExecuted(token, msg.sender, false, amount, curveQuote, totalFee);
    }
}
