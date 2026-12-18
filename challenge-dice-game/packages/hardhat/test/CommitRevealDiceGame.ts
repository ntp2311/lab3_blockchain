import { network } from "hardhat";
import { expect } from "chai";
import { AbiCoder, id, keccak256, parseEther, ZeroHash } from "ethers";

describe("CommitRevealDiceGame", function () {
  const secret = id("local test fixture");
  const initial = parseEther("0.05");
  const fee = parseEther("0.002");
  const bond = parseEther("0.0058");

  async function setup() {
    const { ethers } = await network.create();
    const [player, other] = await ethers.getSigners();
    const game = await ethers.deployContract("CommitRevealDiceGame", [], { value: initial });
    const address = await game.getAddress();
    const commitment = keccak256(
      AbiCoder.defaultAbiCoder().encode(["bytes32", "address", "address", "uint256"], [secret, player.address, address, 0]),
    );
    await game.commitRoll(commitment, { value: fee + bond });
    return { ethers, game, player, other, address };
  }

  it("binds the reveal to the player and secret and settles only once", async function () {
    const { ethers, game, player, other, address } = await setup();
    await expect(game.revealRoll.staticCall(secret)).to.be.revertedWithCustomError(game, "RevealTooEarly");
    await expect(game.connect(other).revealRoll(secret)).to.be.revertedWithCustomError(game, "NoPendingRoll");
    await expect(game.revealRoll(ZeroHash)).to.be.revertedWithCustomError(game, "InvalidReveal");
    const tx = await game.revealRoll(secret);
    const [event] = await game.queryFilter(game.filters.Roll());
    expect(event.args.player).to.equal(player.address);
    expect(event.args.amount).to.equal(fee);
    const won = event.args.roll <= 5n;
    if (won) await expect(tx).to.emit(game, "Winner").withArgs(player.address, bond);
    else await expect(tx).not.to.emit(game, "Winner");
    const balance = initial + fee - (won ? bond : 0n);
    expect(await ethers.provider.getBalance(address)).to.equal(balance);
    expect(await game.prize()).to.equal(won ? balance / 10n : bond);
    await expect(game.revealRoll(secret)).to.be.revertedWithCustomError(game, "NoPendingRoll");
  });

  it("allows reveal through block 200 and lets anyone clear an expired roll", async function () {
    const { ethers, game, other, player } = await setup();
    await ethers.provider.send("hardhat_mine", ["0xc8"]);
    await game.revealRoll.staticCall(secret);
    await expect(game.forfeitExpiredRoll.staticCall()).to.be.revertedWithCustomError(game, "RevealTooEarly");
    await ethers.provider.send("evm_mine", []);
    await expect(game.revealRoll.staticCall(secret)).to.be.revertedWithCustomError(game, "RevealExpired");
    await expect(game.connect(other).forfeitExpiredRoll()).to.emit(game, "RollExpired").withArgs(player.address, bond);
    expect(await game.prize()).to.equal(2n * bond);
    expect((await game.pendingRoll()).player).to.equal(ethers.ZeroAddress);
  });
});
