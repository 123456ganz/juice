// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ModuleEncodeSchema, OpenFourTypes} from "./OpenFourTypes.sol";

interface ITagDescriptor {
    function descriptor() external view returns (bytes8 tagId, string memory tag, string memory version);
}

interface IOpenFourModuleSchema {
    function moduleEncodeSchema() external pure returns (ModuleEncodeSchema memory);
}

interface IOpenFourCore {
    function buy(
        address token,
        uint256 amount,
        uint256 maxPayAmount,
        uint256 options,
        bytes calldata proof
    ) external payable;

    function sell(
        address token,
        uint256 amount,
        uint256 minReceiveAmount,
        uint256 options,
        bytes calldata proof
    ) external;

    function tokens(address token_) external view returns (OpenFourTypes.RuntimeConfig memory);
}

interface IOpenFourTradeModule is ITagDescriptor {
    function init(address token, address fourCore, bytes calldata params, string calldata moduleVersion) external;
    function evaluate(OpenFourTypes.TradeContext calldata ctx) external view returns (OpenFourTypes.TradeResult memory);
    function getInitParams() external view returns (bytes memory);
}

interface IOpenFourCustomDataModule is ITagDescriptor {
    function init(address token, address fourCore, bytes calldata params, string calldata moduleVersion) external;
    function afterHook(OpenFourTypes.TradeHookContext calldata ctx) external;
    function onMigrate(OpenFourTypes.MigrateHookContext calldata ctx) external;
}

interface IOpenFourPresetValidator {
    function validate(uint256 presetId, OpenFourTypes.TokenInitParams calldata params) external view;
}
