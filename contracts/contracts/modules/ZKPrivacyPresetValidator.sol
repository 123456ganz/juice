// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {OpenFourTypes} from "../openfour/OpenFourTypes.sol";
import {IOpenFourPresetValidator} from "../openfour/IOpenFourInterfaces.sol";
import {ZKPrivacyCustomData} from "./ZKPrivacyCustomData.sol";

/**
 * @title ZKPrivacyPresetValidator
 * @notice Official OpenFour `IOpenFourPresetValidator` for Juice ZK Fair Launch Presets.
 *         Enforces both the upstream OpenFour base preset validator (e.g., Bonding V1 supply &
 *         raise bounds) AND Juice's Groth16 / anti-honeypot / private-window safety invariants
 *         before OpenFourCore deploys a single token or module BeaconProxy.
 */
contract ZKPrivacyPresetValidator is IOpenFourPresetValidator {
    uint16 public constant MAX_FEE_BPS = 1000; // 10% hard anti-honeypot cap
    uint256 public constant MAX_PRIVATE_WINDOW = 30 days;
    uint256 public constant SNARK_SCALAR_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;

    error ValidatorMissingCustomData();
    error ValidatorInvalidVerifier();
    error ValidatorInvalidMerkleRoot();
    error ValidatorInvalidLaunchScope();
    error ValidatorInvalidTierConfig();
    error ValidatorFeeTooHigh(uint16 feeBps);
    error ValidatorZeroFeeRecipient();
    error ValidatorPrivateWindowTooLong(uint256 privateWindowEnd);

    /// @notice Optional upstream OpenFour base validator (e.g., official Bonding V1 validator).
    address public immutable baseValidator;

    constructor(address baseValidator_) {
        baseValidator = baseValidator_;
    }

    function validate(
        uint256 presetId,
        OpenFourTypes.TokenInitParams calldata params
    ) external view override {
        if (baseValidator != address(0)) {
            IOpenFourPresetValidator(baseValidator).validate(presetId, params);
        }

        if (params.customDataParams.length == 0) revert ValidatorMissingCustomData();

        ZKPrivacyCustomData.InitConfig memory cfg = abi.decode(
            params.customDataParams,
            (ZKPrivacyCustomData.InitConfig)
        );

        if (cfg.verifier == address(0) || cfg.verifier.code.length == 0) {
            revert ValidatorInvalidVerifier();
        }
        if (cfg.merkleRoot == 0 || cfg.merkleRoot >= SNARK_SCALAR_FIELD) {
            revert ValidatorInvalidMerkleRoot();
        }
        if (cfg.launchScope == 0 || cfg.launchScope >= SNARK_SCALAR_FIELD) {
            revert ValidatorInvalidLaunchScope();
        }
        if (cfg.privateWindowEnd > block.timestamp + MAX_PRIVATE_WINDOW) {
            revert ValidatorPrivateWindowTooLong(cfg.privateWindowEnd);
        }
        if (
            cfg.tierThresholds[0] == 0 ||
            cfg.tierThresholds[0] >= cfg.tierThresholds[1] ||
            cfg.tierThresholds[1] >= cfg.tierThresholds[2] ||
            cfg.tierThresholds[2] > type(uint64).max ||
            cfg.tierCaps[0] == 0 ||
            cfg.tierCaps[1] == 0 ||
            cfg.tierCaps[2] == 0
        ) {
            revert ValidatorInvalidTierConfig();
        }
        if (cfg.publicFeeBps > MAX_FEE_BPS) {
            revert ValidatorFeeTooHigh(cfg.publicFeeBps);
        }
        bool anyFee = cfg.publicFeeBps > 0;
        for (uint256 i = 0; i < 3; i++) {
            if (cfg.tierFeesBps[i] > MAX_FEE_BPS) {
                revert ValidatorFeeTooHigh(cfg.tierFeesBps[i]);
            }
            if (cfg.tierFeesBps[i] > 0) anyFee = true;
        }
        if (anyFee && cfg.feeRecipient == address(0)) {
            revert ValidatorZeroFeeRecipient();
        }
    }
}
