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
    uint256 public constant MAX_FAUCET_PER_ADDRESS = 10_000 ether; // Anti-abuse cap per testnet address

    mapping(address => uint256) public faucetClaimedBy;

    event FaucetClaimed(address indexed recipient, uint256 amount);

    constructor() ERC20("Veil Test BNB", "vBNB") {
        require(block.chainid != 56 && block.chainid != 4663, "TestnetOnly");
        _mint(msg.sender, 1_000_000 ether);
    }

    function claimFaucet() external returns (uint256) {
        return _mintFaucet(msg.sender);
    }

    function claimFaucetTo(address recipient) external returns (uint256) {
        require(recipient != address(0), "ZeroAddress");
        return _mintFaucet(recipient);
    }

    function _mintFaucet(address recipient) internal returns (uint256) {
        require(block.chainid != 56 && block.chainid != 4663, "TestnetOnly");
        require(
            faucetClaimedBy[recipient] + FAUCET_AMOUNT <= MAX_FAUCET_PER_ADDRESS,
            "FaucetCapReached"
        );
        faucetClaimedBy[recipient] += FAUCET_AMOUNT;
        _mint(recipient, FAUCET_AMOUNT);
        emit FaucetClaimed(recipient, FAUCET_AMOUNT);
        return FAUCET_AMOUNT;
    }
}
