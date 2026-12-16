// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title VeilQuoteToken (vBNB)
 * @notice Self-mintable testnet quote currency for VeilFour OpenFour Private Launches
 *         on BSC Testnet so testers and judges never run out of scarce tBNB faucets.
 */
contract VeilQuoteToken is ERC20 {
    uint256 public constant FAUCET_AMOUNT = 100 ether; // 100 vBNB per claim

    event FaucetClaimed(address indexed recipient, uint256 amount);

    constructor() ERC20("Veil Test BNB", "vBNB") {
        _mint(msg.sender, 1_000_000 ether);
    }

    function claimFaucet() external returns (uint256) {
        _mint(msg.sender, FAUCET_AMOUNT);
        emit FaucetClaimed(msg.sender, FAUCET_AMOUNT);
        return FAUCET_AMOUNT;
    }

    function claimFaucetTo(address recipient) external returns (uint256) {
        require(recipient != address(0), "ZeroAddress");
        _mint(recipient, FAUCET_AMOUNT);
        emit FaucetClaimed(recipient, FAUCET_AMOUNT);
        return FAUCET_AMOUNT;
    }
}
