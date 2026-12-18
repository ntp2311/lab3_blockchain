
// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "./YourToken.sol";

contract Vendor is Ownable {
    YourToken public immutable yourToken;

    uint256 public constant tokensPerEth = 100;

    error InvalidEthAmount();
    error InvalidTokenAmount();
    error InsufficientVendorTokenBalance(
        uint256 available, uint256 required
    );
    error InsufficientVendorEthBalance(
        uint256 available, uint256 required
    );
    error EthTransferFailed(address to, uint256 amount);
    error TokenTransferFailed();

    event BuyTokens(
        address indexed buyer,
        uint256 amountOfETH,
        uint256 amountOfTokens
    );

    event SellTokens(
        address indexed seller,
        uint256 amountOfTokens,
        uint256 amountOfETH
    );

    constructor(address tokenAddress) Ownable(msg.sender) {
        yourToken = YourToken(tokenAddress);
    }

    function buyTokens() external payable {
        if (msg.value == 0) revert InvalidEthAmount();

        uint256 quantity = msg.value * tokensPerEth;
        uint256 stock = yourToken.balanceOf(address(this));

        if (stock < quantity)
            revert InsufficientVendorTokenBalance(stock, quantity);

        if (!yourToken.transfer(msg.sender, quantity))
            revert TokenTransferFailed();

        emit BuyTokens(msg.sender, msg.value, quantity);
    }

    function withdraw() public onlyOwner {
        _sendETH(owner(), address(this).balance);
    }

    function sellTokens(uint256 amount) public {
        if (amount == 0) revert InvalidTokenAmount();

        uint256 proceeds = amount / tokensPerEth;
        uint256 balance = address(this).balance;

        if (balance < proceeds)
            revert InsufficientVendorEthBalance(balance, proceeds);

        if (!yourToken.transferFrom(
            msg.sender, address(this), amount
        )) revert TokenTransferFailed();

        _sendETH(msg.sender, proceeds);

        emit SellTokens(msg.sender, amount, proceeds);
    }

    function _sendETH(address recipient, uint256 amount) private {
        (bool success,) = payable(recipient).call{value: amount}("");

        if (!success)
            revert EthTransferFailed(recipient, amount);
    }
}
