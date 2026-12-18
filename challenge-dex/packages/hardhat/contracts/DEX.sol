// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
contract DEX {
    error DexAlreadyInitialized();
    error TokenTransferFailed();
    error InvalidEthAmount();
    error InvalidTokenAmount();
    error InsufficientTokenBalance(uint256 available, uint256 required);
    error InsufficientTokenAllowance(uint256 available, uint256 required);
    error EthTransferFailed(address to, uint256 amount);
    error InsufficientLiquidity(uint256 available, uint256 required);
    IERC20 public immutable token;
    uint256 public totalLiquidity;
    mapping(address => uint256) public liquidity;
    event EthToTokenSwap(address swapper, uint256 tokenOutput, uint256 ethInput);
    event TokenToEthSwap(address swapper, uint256 tokensInput, uint256 ethOutput);
    event LiquidityProvided(address liquidityProvider, uint256 liquidityMinted, uint256 ethInput, uint256 tokensInput);
    event LiquidityRemoved(address liquidityRemover, uint256 liquidityWithdrawn, uint256 tokensOutput, uint256 ethOutput);
    constructor(address tokenAddr) { token = IERC20(tokenAddr); }
    function init(uint256 tokens) public payable returns (uint256 initialLiquidity) {
        if (totalLiquidity != 0) revert DexAlreadyInitialized();
        if (msg.value == 0) revert InvalidEthAmount();
        if (tokens == 0) revert InvalidTokenAmount();
        totalLiquidity = address(this).balance;
        liquidity[msg.sender] = totalLiquidity;
        _pull(tokens);
        return totalLiquidity;
    }
    function price(uint256 xInput, uint256 xReserves, uint256 yReserves) public pure returns (uint256 yOutput) {
        uint256 net = xInput * 997;
        return net * yReserves / (1000 * xReserves + net);
    }
    function getLiquidity(address lp) public view returns (uint256) { return liquidity[lp]; }
    function ethToToken() public payable returns (uint256 tokenOutput) {
        if (msg.value == 0) revert InvalidEthAmount();
        tokenOutput = price(msg.value, address(this).balance-msg.value, token.balanceOf(address(this)));
        if (!token.transfer(msg.sender, tokenOutput)) revert TokenTransferFailed();
        emit EthToTokenSwap(msg.sender, tokenOutput, msg.value);
    }
    function tokenToEth(uint256 tokenInput) public returns (uint256 ethOutput) {
        if (tokenInput == 0) revert InvalidTokenAmount();
        ethOutput = price(tokenInput, token.balanceOf(address(this)), address(this).balance);
        _pull(tokenInput);
        _send(ethOutput);
        emit TokenToEthSwap(msg.sender, tokenInput, ethOutput);
    }
    function deposit() public payable returns (uint256 tokensDeposited) {
        if (msg.value == 0) revert InvalidEthAmount();
        uint256 ethReserve = address(this).balance - msg.value;
        tokensDeposited = msg.value * token.balanceOf(address(this)) / ethReserve + 1;
        uint256 shares = msg.value * totalLiquidity / ethReserve;
        liquidity[msg.sender] += shares;
        totalLiquidity += shares;
        _pull(tokensDeposited);
        emit LiquidityProvided(msg.sender, shares, msg.value, tokensDeposited);
    }
    function withdraw(uint256 amount) public returns (uint256 ethAmount, uint256 tokenAmount) {
        uint256 shares = liquidity[msg.sender];
        if (amount > shares) revert InsufficientLiquidity(shares, amount);
        ethAmount = amount * address(this).balance / totalLiquidity;
        tokenAmount = amount * token.balanceOf(address(this)) / totalLiquidity;
        liquidity[msg.sender] = shares - amount;
        totalLiquidity -= amount;
        if (!token.transfer(msg.sender, tokenAmount)) revert TokenTransferFailed();
        _send(ethAmount);
        emit LiquidityRemoved(msg.sender, amount, tokenAmount, ethAmount);
    }
    function _pull(uint256 amount) private {
        uint256 balance = token.balanceOf(msg.sender);
        if (balance < amount) revert InsufficientTokenBalance(balance, amount);
        uint256 allowed = token.allowance(msg.sender, address(this));
        if (allowed < amount) revert InsufficientTokenAllowance(allowed, amount);
        if (!token.transferFrom(msg.sender, address(this), amount)) revert TokenTransferFailed();
    }
    function _send(uint256 amount) private {
        (bool sent,) = payable(msg.sender).call{value:amount}("");
        if (!sent) revert EthTransferFailed(msg.sender, amount);
    }
}