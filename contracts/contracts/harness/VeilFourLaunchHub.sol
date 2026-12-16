// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {OpenFourTypes} from "../openfour/OpenFourTypes.sol";
import {
    IOpenFourCore,
    IOpenFourTradeModule,
    IOpenFourCustomDataModule
} from "../openfour/IOpenFourInterfaces.sol";
import {ZKPrivacyCustomData} from "../modules/ZKPrivacyCustomData.sol";
import {VeilMemeToken} from "../tokens/VeilMemeToken.sol";

/**
 * @title VeilFourLaunchHub
 * @notice OpenFourCore-compatible Private Fair Launch Hub for BSC Testnet using EIP-1167
 *         minimal proxy Clones (mirroring OpenFour's production clone architecture).
 *         Uses VeilQuoteToken (vBNB) as quote currency so users and judges can mint
 *         unlimited testnet funds via vBNB.claimFaucet().
 */
contract VeilFourLaunchHub is IOpenFourCore, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant PRICE_PER_TOKEN = 1e15; // 0.001 vBNB per token (1e18 scale)
    uint256 public constant MAX_PRIVATE_WINDOW = 30 days;

    address public immutable quoteToken;
    address public immutable verifier;
    address public immutable customDataImpl;
    address public immutable tradeModuleImpl;

    address[] public allLaunches;
    mapping(address => OpenFourTypes.RuntimeConfig) private _configs;
    mapping(address => uint256) public remainingForSale;
    mapping(address => uint256) public totalRaised;

    event PrivateLaunchCreated(
        address indexed token,
        string name,
        string symbol,
        address indexed creator,
        address tradeModule,
        address customData,
        uint256 launchScope,
        uint256 privateWindowEnd
    );

    event TradeExecuted(
        address indexed token,
        address indexed trader,
        bool isBuy,
        uint256 amount,
        uint256 curveQuote,
        uint256 totalFee
    );

    constructor(
        address quoteToken_,
        address verifier_,
        address customDataImpl_,
        address tradeModuleImpl_
    ) {
        require(
            quoteToken_ != address(0) &&
                verifier_ != address(0) &&
                customDataImpl_ != address(0) &&
                tradeModuleImpl_ != address(0),
            "InvalidInit"
        );
        quoteToken = quoteToken_;
        verifier = verifier_;
        customDataImpl = customDataImpl_;
        tradeModuleImpl = tradeModuleImpl_;
    }

    function getLaunchesCount() external view returns (uint256) {
        return allLaunches.length;
    }

    function getAllLaunches() external view returns (address[] memory) {
        return allLaunches;
    }

    function tokens(address token_) external view override returns (OpenFourTypes.RuntimeConfig memory) {
        return _configs[token_];
    }

    function createPrivateLaunch(
        string calldata name,
        string calldata symbol,
        uint256 saleAmount,
        uint256 privateWindowDuration,
        uint256 merkleRoot,
        uint256 launchScope,
        uint256[3] calldata tierThresholds,
        uint256[3] calldata tierCaps,
        uint16[3] calldata tierFeesBps,
        uint16 publicFeeBps,
        bool lockSellInPrivate
    ) external returns (address tokenAddr, address tradeAddr, address customDataAddr) {
        require(saleAmount >= 1 ether, "SaleTooSmall");
        require(merkleRoot != 0, "ZeroRoot");
        require(privateWindowDuration <= MAX_PRIVATE_WINDOW, "WindowTooLong");

        VeilMemeToken meme = new VeilMemeToken(name, symbol, saleAmount, address(this));
        tokenAddr = address(meme);

        // EIP-1167 minimal clones matching OpenFour's low-gas module cloning pattern
        customDataAddr = Clones.clone(customDataImpl);
        tradeAddr = Clones.clone(tradeModuleImpl);

        uint256 windowEnd = block.timestamp + privateWindowDuration;

        ZKPrivacyCustomData.InitConfig memory cfg = ZKPrivacyCustomData.InitConfig({
            verifier: verifier,
            merkleRoot: merkleRoot,
            privateWindowEnd: windowEnd,
            launchScope: launchScope,
            feeRecipient: msg.sender,
            tierThresholds: tierThresholds,
            tierCaps: tierCaps,
            tierFeesBps: tierFeesBps,
            publicFeeBps: publicFeeBps,
            lockSellInPrivate: lockSellInPrivate
        });

        IOpenFourCustomDataModule(customDataAddr).init(tokenAddr, address(this), abi.encode(cfg), "1.0.0");
        IOpenFourTradeModule(tradeAddr).init(tokenAddr, address(this), bytes(""), "1.0.0");

        _configs[tokenAddr] = OpenFourTypes.RuntimeConfig({
            version: 1,
            creator: msg.sender,
            presetId: 9001,
            token: tokenAddr,
            name: name,
            symbol: symbol,
            maxSupply: saleAmount,
            saleAmount: saleAmount,
            raiseAmount: (saleAmount * PRICE_PER_TOKEN) / 1e18,
            quoteAsset: quoteToken,
            vault: address(this),
            curveModule: address(this),
            tradeModule: tradeAddr,
            migrateModule: address(this),
            tokenModule: address(this),
            customData: customDataAddr,
            createBlock: block.number,
            exists: true,
            paused: false,
            antiSniperEnabled: true
        });

        remainingForSale[tokenAddr] = saleAmount;
        allLaunches.push(tokenAddr);

        emit PrivateLaunchCreated(
            tokenAddr,
            name,
            symbol,
            msg.sender,
            tradeAddr,
            customDataAddr,
            launchScope,
            windowEnd
        );
    }

    function buy(
        address token,
        uint256 amount,
        uint256 maxPayAmount,
        uint256 /* options */,
        bytes calldata proof
    ) external payable override nonReentrant {
        require(msg.value == 0, "NativeBNBNotAccepted");
        OpenFourTypes.RuntimeConfig memory cfg = _configs[token];
        require(cfg.exists && !cfg.paused, "InvalidToken");
        require(amount > 0 && amount <= remainingForSale[token], "InvalidAmount");

        // Round quote UP on buy so dust trades cannot underflow totalRaised on consolidated sell
        uint256 curveQuote = (amount * PRICE_PER_TOKEN + 1e18 - 1) / 1e18;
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
            if (res.fees[i].bps > 0 && res.fees[i].recipient != address(0)) {
                totalFee += (curveQuote * res.fees[i].bps + 9_999) / 10_000;
            }
        }
        uint256 totalPay = curveQuote + totalFee;
        require(totalPay <= maxPayAmount, "SlippageExceeded");

        // CEI: update internal accounting & consume nullifier quota before transferring tokens out
        remainingForSale[token] -= amount;
        totalRaised[token] += curveQuote;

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

        IERC20(quoteToken).safeTransferFrom(msg.sender, address(this), totalPay);
        for (uint256 i = 0; i < res.fees.length; i++) {
            if (res.fees[i].bps > 0 && res.fees[i].recipient != address(0)) {
                uint256 fee = (curveQuote * res.fees[i].bps + 9_999) / 10_000;
                if (fee > 0) {
                    IERC20(quoteToken).safeTransfer(res.fees[i].recipient, fee);
                }
            }
        }
        IERC20(token).safeTransfer(msg.sender, amount);

        emit TradeExecuted(token, msg.sender, true, amount, curveQuote, totalFee);
    }

    function sell(
        address token,
        uint256 amount,
        uint256 minReceiveAmount,
        uint256 /* options */,
        bytes calldata proof
    ) external override nonReentrant {
        OpenFourTypes.RuntimeConfig memory cfg = _configs[token];
        require(cfg.exists && !cfg.paused, "InvalidToken");
        require(amount > 0, "InvalidAmount");

        // Round quote DOWN on sell (protects pool solvency against dust rounding)
        uint256 curveQuote = (amount * PRICE_PER_TOKEN) / 1e18;
        require(curveQuote > 0, "QuoteTooSmall");
        require(curveQuote <= totalRaised[token], "InsufficientLiquidity");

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
            if (res.fees[i].bps > 0 && res.fees[i].recipient != address(0)) {
                totalFee += (curveQuote * res.fees[i].bps + 9_999) / 10_000;
            }
        }
        require(totalFee <= curveQuote, "FeeExceedsQuote");
        uint256 payout = curveQuote - totalFee;
        require(payout >= minReceiveAmount, "SlippageExceeded");

        // CEI: update state before external token transfers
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

        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        // Properly disburse sell fees to recipients instead of trapping them in the Hub
        for (uint256 i = 0; i < res.fees.length; i++) {
            if (res.fees[i].bps > 0 && res.fees[i].recipient != address(0)) {
                uint256 fee = (curveQuote * res.fees[i].bps + 9_999) / 10_000;
                if (fee > 0) {
                    IERC20(quoteToken).safeTransfer(res.fees[i].recipient, fee);
                }
            }
        }
        IERC20(quoteToken).safeTransfer(msg.sender, payout);

        emit TradeExecuted(token, msg.sender, false, amount, curveQuote, totalFee);
    }
}
