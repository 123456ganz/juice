// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    ModuleEncodeSchema,
    ParamDescriptor,
    OpenFourTypes
} from "../openfour/OpenFourTypes.sol";
import {
    IOpenFourCustomDataModule,
    IOpenFourModuleSchema
} from "../openfour/IOpenFourInterfaces.sol";

interface IGroth16EligibilityVerifier {
    function verifyProof(
        uint256[2] calldata _pA,
        uint256[2][2] calldata _pB,
        uint256[2] calldata _pC,
        uint256[5] calldata _pubSignals
    ) external view returns (bool);
}

/**
 * @title ZKPrivacyCustomData
 * @notice Custom OpenFour Slot-5 (CustomData) module for VeilFour Private Fair Launches
 *         and Anonymous Token-Gated Clubs on BNB Chain.
 *
 * Stores per-token privacy parameters (Poseidon Merkle root, private window end,
 * tier caps/fees, and launch scope), enforces per-identity nullifier quota updates
 * during OpenFourCore.afterHook(), and supports standalone selective-disclosure
 * anonymous club pass claims without linking main wallets.
 */
contract ZKPrivacyCustomData is IOpenFourCustomDataModule, IOpenFourModuleSchema {
    string public constant TAG_NAME = "module.data.zk_fair_launch";
    bytes8 public constant TAG_ID = bytes8(keccak256(bytes(TAG_NAME)));
    uint16 public constant MAX_FEE_BPS = 1000; // 10% hard cap prevents honeypot launches
    uint256 public constant SNARK_SCALAR_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;

    error AlreadyInitialized();
    error OnlyFourCore();
    error InvalidVerifier();
    error InvalidMerkleRoot();
    error InvalidTierConfig();
    error InvalidFeeBps(uint16 feeBps);
    error InvalidLaunchScope();
    error InvalidTokenAddress();
    error InvalidProofInAfterHook();
    error NullifierQuotaExceeded(uint256 nullifierHash, uint256 used, uint256 cap);
    error ClubPassAlreadyClaimed(uint256 clubEpoch, uint256 nullifierHash);
    error InvalidClubProof();
    error InvalidClubThreshold(uint256 minThreshold);

    struct InitConfig {
        address verifier;
        uint256 merkleRoot;
        uint256 privateWindowEnd;
        uint256 launchScope;
        address feeRecipient;
        uint256[3] tierThresholds; // [Bronze, Silver, Whale 4STOCK VIP]
        uint256[3] tierCaps;       // Quote wei cap per identity nullifier per tier
        uint16[3] tierFeesBps;     // Dynamic protocol/module fee bps per tier
        uint16 publicFeeBps;       // Standard fee bps once public phase starts
        bool lockSellInPrivate;    // Prevent instant dump during private launch window
    }

    struct ClubPass {
        address holderFreshAddress;
        uint8 tier;
        uint256 claimedAt;
        bool exists;
    }

    address public token;
    address public fourCore;
    string public moduleVersion;
    bytes private _initParams;
    bool public initialized;

    address public verifier;
    uint256 public merkleRoot;
    uint256 public privateWindowEnd;
    uint256 public launchScope;
    address public feeRecipient;
    uint16 public publicFeeBps;
    bool public lockSellInPrivate;

    uint256[3] public tierThresholds;
    uint256[3] public tierCaps;
    uint16[3] public tierFeesBps;

    // Anti-Sybil state: nullifierHash => cumulative quote wei spent across ANY fresh wallets
    mapping(uint256 => uint256) public nullifierQuotaUsed;
    uint256 public privateBuyCount;
    uint256 public totalPrivateQuoteVolume;

    // Anonymous Token-Gated Club passes: clubEpoch => nullifierHash => ClubPass
    mapping(uint256 => mapping(uint256 => ClubPass)) public clubPasses;
    mapping(uint256 => uint256) public clubEpochMemberCount;

    event PrivacyLaunchConfigured(
        address indexed token,
        uint256 merkleRoot,
        uint256 privateWindowEnd,
        uint256 launchScope
    );
    event PrivateQuotaConsumed(
        address indexed token,
        uint256 indexed nullifierHash,
        address indexed freshBuyer,
        uint8 tier,
        uint256 quoteAmount,
        uint256 cumulativeUsed
    );
    event PrivateLaunchGraduated(
        address indexed token,
        uint256 totalRaised,
        uint256 privateBuyCount
    );
    event AnonymousClubPassClaimed(
        uint256 indexed clubEpoch,
        uint256 indexed nullifierHash,
        address indexed freshClaimant,
        uint8 tier
    );

    modifier onlyFourCore() {
        if (msg.sender != fourCore) revert OnlyFourCore();
        _;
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
        ParamDescriptor[] memory params = new ParamDescriptor[](5);
        params[0] = ParamDescriptor({
            name: "merkleRoot",
            abiType: "uint256",
            decimals: 0,
            optional: false,
            title: "Holder Snapshot Merkle Root",
            defaultValue: "0",
            hint: "Poseidon Merkle root of eligible 4STOCK / Four.meme holder commitments",
            minValue: "1",
            maxValue: ""
        });
        params[1] = ParamDescriptor({
            name: "privateWindowEnd",
            abiType: "uint256",
            decimals: 0,
            optional: false,
            title: "Private Window End Timestamp",
            defaultValue: "0",
            hint: "Unix timestamp when ZK private early access transitions to public trading",
            minValue: "0",
            maxValue: ""
        });
        params[2] = ParamDescriptor({
            name: "launchScope",
            abiType: "uint256",
            decimals: 0,
            optional: false,
            title: "Launch Nullifier Scope",
            defaultValue: "1",
            hint: "Unique scope ID preventing cross-launch nullifier replay",
            minValue: "1",
            maxValue: ""
        });
        params[3] = ParamDescriptor({
            name: "publicFeeBps",
            abiType: "uint16",
            decimals: 2,
            optional: false,
            title: "Public Phase Fee (bps)",
            defaultValue: "100",
            hint: "Trading fee in basis points after private window ends",
            minValue: "0",
            maxValue: "1000"
        });
        params[4] = ParamDescriptor({
            name: "lockSellInPrivate",
            abiType: "bool",
            decimals: 0,
            optional: true,
            title: "Lock Sells During Private Window",
            defaultValue: "true",
            hint: "Prevents early dump manipulation before public bonding curve opens",
            minValue: "",
            maxValue: ""
        });
        return ModuleEncodeSchema({kind: "customData", version: 1, params: params});
    }

    constructor() {
        // Lock the implementation contract against direct initialization (EIP-1167 clones start with initialized = false)
        initialized = true;
    }

    function init(
        address token_,
        address fourCore_,
        bytes calldata params,
        string calldata moduleVersion_
    ) external override {
        if (initialized) revert AlreadyInitialized();
        if (token_ == address(0) || fourCore_ == address(0)) revert InvalidTokenAddress();
        InitConfig memory cfg = abi.decode(params, (InitConfig));
        if (cfg.verifier == address(0) || cfg.verifier.code.length == 0) revert InvalidVerifier();
        if (cfg.merkleRoot == 0 || cfg.merkleRoot >= SNARK_SCALAR_FIELD) revert InvalidMerkleRoot();
        if (cfg.launchScope == 0 || cfg.launchScope >= SNARK_SCALAR_FIELD) revert InvalidLaunchScope();
        if (
            cfg.tierThresholds[0] == 0 ||
            cfg.tierThresholds[0] >= cfg.tierThresholds[1] ||
            cfg.tierThresholds[1] >= cfg.tierThresholds[2] ||
            cfg.tierThresholds[2] > type(uint64).max ||
            cfg.tierCaps[0] == 0 ||
            cfg.tierCaps[1] == 0 ||
            cfg.tierCaps[2] == 0
        ) revert InvalidTierConfig();
        if (cfg.publicFeeBps > MAX_FEE_BPS) revert InvalidFeeBps(cfg.publicFeeBps);
        for (uint256 i = 0; i < 3; i++) {
            if (cfg.tierFeesBps[i] > MAX_FEE_BPS) revert InvalidFeeBps(cfg.tierFeesBps[i]);
        }

        initialized = true;
        token = token_;
        fourCore = fourCore_;
        _initParams = params;
        moduleVersion = moduleVersion_;

        verifier = cfg.verifier;
        merkleRoot = cfg.merkleRoot;
        privateWindowEnd = cfg.privateWindowEnd;
        launchScope = cfg.launchScope;
        feeRecipient = cfg.feeRecipient;
        tierThresholds = cfg.tierThresholds;
        tierCaps = cfg.tierCaps;
        tierFeesBps = cfg.tierFeesBps;
        publicFeeBps = cfg.publicFeeBps;
        lockSellInPrivate = cfg.lockSellInPrivate;

        emit PrivacyLaunchConfigured(token_, cfg.merkleRoot, cfg.privateWindowEnd, cfg.launchScope);
    }

    /**
     * @notice Resolves a claimed ZK minThreshold into tier index (1..3), cap, and feeBps.
     *         Returns tier = 0 if minThreshold does not match a configured tier.
     */
    function resolveTier(
        uint256 minThreshold
    ) public view returns (uint8 tier, uint256 cap, uint16 feeBps) {
        for (uint8 i = 0; i < 3; i++) {
            if (minThreshold == tierThresholds[i]) {
                return (i + 1, tierCaps[i], tierFeesBps[i]);
            }
        }
        return (0, 0, 0);
    }

    /**
     * @notice Called by OpenFourCore immediately after a buy or sell succeeds.
     *         Consumes per-identity nullifier quota during the Private Window.
     */
    function afterHook(OpenFourTypes.TradeHookContext calldata ctx) external override onlyFourCore {
        if (ctx.token != token) revert InvalidTokenAddress();
        if (!ctx.isBuy || ctx.timestamp >= privateWindowEnd) {
            return;
        }
        if (ctx.proof.length != 352) {
            revert InvalidProofInAfterHook();
        }

        (
            ,
            ,
            ,
            uint256 nullifierHash,
            uint256 minThreshold,
            /* uint256 rawRecipient */
        ) = abi.decode(
                ctx.proof,
                (uint256[2], uint256[2][2], uint256[2], uint256, uint256, uint256)
            );

        (uint8 tier, uint256 cap, ) = resolveTier(minThreshold);
        uint256 used = nullifierQuotaUsed[nullifierHash];
        if (tier == 0 || used > cap || ctx.curveQuote > cap - used) {
            revert NullifierQuotaExceeded(nullifierHash, used, cap);
        }
        uint256 nextUsed = used + ctx.curveQuote;

        nullifierQuotaUsed[nullifierHash] = nextUsed;
        privateBuyCount += 1;
        totalPrivateQuoteVolume += ctx.curveQuote;

        emit PrivateQuotaConsumed(
            ctx.token,
            nullifierHash,
            ctx.trader,
            tier,
            ctx.curveQuote,
            nextUsed
        );
    }

    function onMigrate(OpenFourTypes.MigrateHookContext calldata ctx) external override onlyFourCore {
        if (ctx.token != token) revert InvalidTokenAddress();
        emit PrivateLaunchGraduated(ctx.token, ctx.totalRaised, privateBuyCount);
    }

    /**
     * @notice Standalone view verifier for Anonymous Token-Gated Clubs & Selective Portfolio Proofs.
     *         Verifies that a holder controls a leaf in `merkleRoot` with balance >= `minThreshold`
     *         without revealing their main wallet or exact holding amount.
     */
    function verifyClubMembership(
        uint256[2] calldata pA,
        uint256[2][2] calldata pB,
        uint256[2] calldata pC,
        uint256 nullifierHash,
        uint256 minThreshold,
        uint256 clubEpoch,
        address claimant
    ) public view returns (bool valid, uint8 tier) {
        (tier, , ) = resolveTier(minThreshold);
        if (tier == 0) return (false, 0);

        uint256[5] memory pubSignals = [
            nullifierHash,
            merkleRoot,
            minThreshold,
            clubEpoch,
            uint256(uint160(claimant))
        ];

        try IGroth16EligibilityVerifier(verifier).verifyProof(pA, pB, pC, pubSignals) returns (
            bool ok
        ) {
            return (ok, ok ? tier : 0);
        } catch {
            return (false, 0);
        }
    }

    /**
     * @notice Claims an on-chain Anonymous Token-Gated Club Pass bound to a fresh wallet
     *         and scoped nullifier (prevents double-claiming while keeping main wallet private).
     */
    function claimAnonymousClubPass(
        uint256[2] calldata pA,
        uint256[2][2] calldata pB,
        uint256[2] calldata pC,
        uint256 nullifierHash,
        uint256 minThreshold,
        uint256 clubEpoch
    ) external returns (uint8 tier) {
        if (clubPasses[clubEpoch][nullifierHash].exists) {
            revert ClubPassAlreadyClaimed(clubEpoch, nullifierHash);
        }

        (uint8 resolvedTier, , ) = resolveTier(minThreshold);
        if (resolvedTier == 0) revert InvalidClubThreshold(minThreshold);

        (bool valid, ) = verifyClubMembership(
            pA,
            pB,
            pC,
            nullifierHash,
            minThreshold,
            clubEpoch,
            msg.sender
        );
        if (!valid) revert InvalidClubProof();
        tier = resolvedTier;

        clubPasses[clubEpoch][nullifierHash] = ClubPass({
            holderFreshAddress: msg.sender,
            tier: tier,
            claimedAt: block.timestamp,
            exists: true
        });
        clubEpochMemberCount[clubEpoch] += 1;

        emit AnonymousClubPassClaimed(clubEpoch, nullifierHash, msg.sender, tier);
    }

    function getInitParams() external view returns (bytes memory) {
        return _initParams;
    }

    function getTierConfig()
        external
        view
        returns (
            uint256[3] memory thresholds,
            uint256[3] memory caps,
            uint16[3] memory feesBps
        )
    {
        return (tierThresholds, tierCaps, tierFeesBps);
    }
}
