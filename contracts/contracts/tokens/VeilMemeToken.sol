// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title VeilMemeToken
 * @notice ERC-20 launch token created by VeilFourLaunchHub for OpenFour Private Fair Launches.
 */
contract VeilMemeToken is ERC20 {
    address public immutable launchHub;

    constructor(
        string memory name_,
        string memory symbol_,
        uint256 totalSupply_,
        address custodian_
    ) ERC20(name_, symbol_) {
        launchHub = custodian_;
        _mint(custodian_, totalSupply_);
    }
}
