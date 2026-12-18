// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    ModuleEncodeSchema,
    ParamDescriptor,
    OpenFourTypes
} from "../openfour/OpenFourTypes.sol";
import {
    IOpenFourCore,
    IOpenFourTradeModule,
    IOpenFourModuleSchema
} from "../openfour/IOpenFourInterfaces.sol";
import {ZKPrivacyCustomData, IGroth16EligibilityVerifier} from "./ZKPrivacyCustomData.sol";

interface IOpenFourTokenView {
    function customData() external view returns (address);
}

/**
 * @title ZKPrivacyTradeModule
 * @notice Custom OpenFour Slot-3 (Trade) module implementing ZK-gated Private Fair Launches
 *         with cryptographic recipient binding (anti-proof-theft), per-identity nullifier caps
 *         (anti-Sybil), and ZK-tiered dynamic fees.
 *
 * Strictly obeys OpenFour developer rules:
 *  - `evaluate()` is view-only.
 *  - Ordinary rejections ALWAYS return `allowed = false` with ABI-encoded `revertData`
 *    and NEVER revert inside `evaluate()`.
 */
contract ZKPrivacyTradeModule is IOpenFourTradeModule, IOpenFourModuleSchema {
    string public constant TAG_NAME = "module.trade.zk_private_launch";
    bytes8 public constant TAG_ID = bytes8(keccak256(bytes(TAG_NAME)));

    // Canonical rejection errors encoded into TradeResult.revertData
    error ProofRequired();
    error MalformedProofPayload(uint256 byteLength);
    error InvalidProofRecipient(address boundRecipient, address actualTrader);
    error InvalidTierThreshold(uint256 minThreshold);
    error NullifierQuotaExceeded(uint256 nullifierHash, uint256 used, uint256 cap);
    error InvalidZKProof();
    error SellLockedDuringPrivateWindow(uint256 unlockTimestamp);
    error CustomDataNotConfigured();
    error InvalidTokenAddress();
    error AlreadyInitialized();

    address public token;
    address public fourCore;
    string public moduleVersion;
    bytes private _initParams;
    bool public initialized;

    constructor() {
        // Lock the implementation contract against direct initialization (EIP-1167 clones start with initialized = false)
        initialized = true;
    }

    function descriptor()
        external
        view
        override
        returns (bytes8 tagId, string memory tag, string memory version)
    {
        return (TAG_ID, TAG_NAME, bytes(moduleVersion).length > 0 ? moduleVersion : "1.0.0");
    }

    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        ParamDescriptor[] memory params = new ParamDescriptor[](1);
        params[0] = ParamDescriptor({
            name: "mode",
            abiType: "string",
            decimals: 0,
            optional: true,
            title: "Privacy Gate Mode",
            defaultValue: "groth16-tiered",
            hint: "Reads per-token Merkle root, private window, and tier rules from ZKPrivacyCustomData",
            minValue: "",
            maxValue: ""
        });
        return ModuleEncodeSchema({kind: "trade", version: 1, params: params});
    }

    function init(
        address token_,
        address fourCore_,
        bytes calldata params,
        string calldata moduleVersion_
    ) external override {
        if (initialized) revert AlreadyInitialized();
        if (token_ == address(0) || fourCore_ == address(0)) revert InvalidTokenAddress();
        initialized = true;
        token = token_;
        fourCore = fourCore_;
        _initParams = params;
        moduleVersion = moduleVersion_;
    }

    function getInitParams() external view override returns (bytes memory) {
        return _initParams;
    }

    function evaluate(
        OpenFourTypes.TradeContext calldata ctx
    ) external view override returns (OpenFourTypes.TradeResult memory) {
        if (!initialized || fourCore == address(0) || ctx.token != token) {
            return _reject(abi.encodeWithSelector(CustomDataNotConfigured.selector));
        }

        address customDataAddr = _resolveCustomData(ctx.token);
        if (customDataAddr == address(0)) {
            return _reject(abi.encodeWithSelector(CustomDataNotConfigured.selector));
        }

        ZKPrivacyCustomData custom = ZKPrivacyCustomData(customDataAddr);
        uint256 windowEnd = custom.privateWindowEnd();

        // Phase 2: Public Trading Phase (Private Window ended -> open bonding curve trading)
        if (ctx.timestamp >= windowEnd) {
            return _allow(custom.feeRecipient(), custom.publicFeeBps());
        }

        // Phase 1: Private Window — optionally lock sells to prevent early dump manipulation
        if (!ctx.isBuy) {
            if (custom.lockSellInPrivate()) {
                return _reject(
                    abi.encodeWithSelector(SellLockedDuringPrivateWindow.selector, windowEnd)
                );
            }
            return _allow(custom.feeRecipient(), custom.publicFeeBps());
        }

        // Phase 1 Buy: Require valid 352-byte ABI-encoded Groth16 proof payload
        if (ctx.proof.length == 0) {
            return _reject(abi.encodeWithSelector(ProofRequired.selector));
        }
        if (ctx.proof.length != 352) {
            return _reject(
                abi.encodeWithSelector(MalformedProofPayload.selector, ctx.proof.length)
            );
        }

        // Decode 6th slot as uint256 first so dirty upper 96 bits NEVER revert inside evaluate()!
        (
            uint256[2] memory pA,
            uint256[2][2] memory pB,
            uint256[2] memory pC,
            uint256 nullifierHash,
            uint256 minThreshold,
            uint256 rawRecipient
        ) = abi.decode(
                ctx.proof,
                (uint256[2], uint256[2][2], uint256[2], uint256, uint256, uint256)
            );

        if (rawRecipient > type(uint160).max) {
            return _reject(
                abi.encodeWithSelector(MalformedProofPayload.selector, ctx.proof.length)
            );
        }
        address boundRecipient = address(uint160(rawRecipient));

        // 1. Cryptographic Recipient Binding (prevents mempool proof theft / front-running)
        if (boundRecipient != ctx.trader) {
            return _reject(
                abi.encodeWithSelector(
                    InvalidProofRecipient.selector,
                    boundRecipient,
                    ctx.trader
                )
            );
        }

        // 2. Resolve claimed Selective-Disclosure Tier (Bronze / Silver / Whale 4STOCK VIP)
        (uint8 tier, uint256 cap, uint16 feeBps) = custom.resolveTier(minThreshold);
        if (tier == 0) {
            return _reject(abi.encodeWithSelector(InvalidTierThreshold.selector, minThreshold));
        }

        // 3. Anti-Sybil Per-Identity Quota Check via Nullifier (overflow-safe, non-reverting)
        uint256 used = custom.nullifierQuotaUsed(nullifierHash);
        if (used > cap || ctx.curveQuote > cap - used) {
            return _reject(
                abi.encodeWithSelector(NullifierQuotaExceeded.selector, nullifierHash, used, cap)
            );
        }

        // 4. On-chain Groth16 Verification (never reverts on malformed curve points)
        uint256[5] memory pubSignals = [
            nullifierHash,
            custom.merkleRoot(),
            minThreshold,
            custom.launchScope(),
            uint256(uint160(boundRecipient))
        ];

        try IGroth16EligibilityVerifier(custom.verifier()).verifyProof(pA, pB, pC, pubSignals)
        returns (bool valid) {
            if (!valid) {
                return _reject(abi.encodeWithSelector(InvalidZKProof.selector));
            }
        } catch {
            return _reject(abi.encodeWithSelector(InvalidZKProof.selector));
        }

        // Approved: return ZK-tiered dynamic fee without revealing holder's main wallet or balance
        return _allow(custom.feeRecipient(), feeBps);
    }

    function _resolveCustomData(address token_) internal view returns (address) {
        // 1. Canonical OpenFour token getter (matches FairLaunchTradeModule & live OpenFourToken)
        if (token_.code.length > 0) {
            (bool okTok, bytes memory tokRet) = token_.staticcall(
                abi.encodeWithSelector(IOpenFourTokenView.customData.selector)
            );
            if (okTok && tokRet.length == 32) {
                uint256 rawCd = abi.decode(tokRet, (uint256));
                if (rawCd != 0 && rawCd <= type(uint160).max) {
                    return address(uint160(rawCd));
                }
            }
        }

        // 2. Low-level staticcall to fourCore.tokens(token_) — never reverts on ABI layout differences
        (bool okCore, bytes memory coreRet) = fourCore.staticcall(
            abi.encodeWithSignature("tokens(address)", token_)
        );
        if (!okCore || coreRet.length < 20 * 32) {
            return address(0);
        }

        uint256 word0;
        uint256 word4;
        uint256 word5;
        uint256 candidate;
        assembly {
            word0 := mload(add(coreRet, 32))
            word4 := mload(add(coreRet, 160)) // index 4: name offset in flat 20-word layout
            word5 := mload(add(coreRet, 192)) // index 5: name offset in tuple-wrapped layout
        }

        if (word0 == 0x20 && coreRet.length >= 21 * 32 && word5 == 0x280) {
            // Tuple-wrapped RuntimeConfig (VeilFourLaunchHub / MockOpenFourCoreHarness): customData is word 16
            assembly {
                candidate := mload(add(coreRet, 544))
            }
        } else if (word4 == 0x280) {
            // Live OpenFourCore flat 20-output mapping getter: customData is word 15
            assembly {
                candidate := mload(add(coreRet, 512))
            }
        } else {
            return address(0);
        }

        if (candidate > type(uint160).max) return address(0);
        return address(uint160(candidate));
    }

    function _allow(
        address recipient,
        uint16 feeBps
    ) internal pure returns (OpenFourTypes.TradeResult memory res) {
        res.allowed = true;
        res.minAmount = 1;
        res.maxAmount = type(uint256).max;
        if (recipient != address(0) && feeBps > 0) {
            res.fees = new OpenFourTypes.FeeTier[](1);
            res.fees[0] = OpenFourTypes.FeeTier({recipient: recipient, bps: feeBps});
        } else {
            res.fees = new OpenFourTypes.FeeTier[](0);
        }
    }

    function _reject(bytes memory revertData) internal pure returns (OpenFourTypes.TradeResult memory res) {
        res.allowed = false;
        res.fees = new OpenFourTypes.FeeTier[](0);
        res.revertData = revertData;
    }
}
