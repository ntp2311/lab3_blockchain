import { network } from "hardhat";
import { expect } from "chai";
import type { DiceGame } from "../types/ethers-contracts/index.js";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/types";

describe("DiceGame", function () {
  let ethers: Awaited<ReturnType<typeof network.create>>["ethers"];
  let diceGame: DiceGame;
  let player: HardhatEthersSigner;

  const initialBalance = 50_000_000_000_000_000n;
  const rollFee = 2_000_000_000_000_000n;

  before(async function () {
    ({ ethers } = await network.create());
  });

  beforeEach(async function () {
    [player] = await ethers.getSigners();
    const DiceGameFactory = await ethers.getContractFactory("DiceGame");
    diceGame = (await DiceGameFactory.deploy({ value: initialBalance })) as unknown as DiceGame;
    await diceGame.waitForDeployment();
  });

  it("starts with zero rolls and reserves 10% of the deployment balance", async function () {
    expect(await diceGame.nonce()).to.equal(0n);
    expect(await diceGame.prize()).to.equal(initialBalance / 10n);
  });

  it("counts the full payment above the minimum and rounds down to wei", async function () {
    const payment = rollFee + 9n;
    const tx = await diceGame.rollTheDice({ value: payment });
    const [event] = await diceGame.queryFilter(diceGame.filters.Roll(), tx.blockNumber!, tx.blockNumber!);
    expect(event.args.player).to.equal(player.address);
    expect(event.args.amount).to.equal(payment);
    const pot = initialBalance / 10n + (payment * 40n) / 100n;
    if (event.args.roll <= 5n) {
      await expect(tx).to.emit(diceGame, "Winner").withArgs(player.address, pot);
      expect(await diceGame.prize()).to.equal((initialBalance + payment - pot) / 10n);
    } else {
      await expect(tx).not.to.emit(diceGame, "Winner");
      expect(await diceGame.prize()).to.equal(pot);
    }
  });

  it("increments nonce, updates prize, and emits Roll and Winner correctly", async function () {
    this.timeout(60_000);

    const diceGameAddress = await diceGame.getAddress();
    let expectedPrize = initialBalance / 10n;
    let expectedBalance = initialBalance;
    let sawWinner = false;
    let sawLosingRoll = false;

    for (let index = 0; index < 64 && !(sawWinner && sawLosingRoll); index++) {
      const nonceBefore = await diceGame.nonce();
      const tx = await diceGame.connect(player).rollTheDice({ value: rollFee });
      const receipt = await tx.wait();
      expect(receipt).not.to.equal(null);
      if (!receipt) throw new Error("Roll transaction receipt is missing");

      const gameEvents = receipt.logs.flatMap(log => {
        if (log.address.toLowerCase() !== diceGameAddress.toLowerCase()) return [];
        const parsed = diceGame.interface.parseLog(log);
        return parsed ? [parsed] : [];
      });
      const rollEvents = gameEvents.filter(event => event.name === "Roll");
      expect(rollEvents).to.have.length(1);

      const rollEvent = rollEvents[0];
      expect(rollEvent.args.player).to.equal(player.address);
      expect(rollEvent.args.amount).to.equal(rollFee);
      const roll = BigInt(rollEvent.args.roll);
      expect(roll).to.be.within(0n, 15n);
      expect(await diceGame.nonce()).to.equal(nonceBefore + 1n);

      expectedBalance += rollFee;
      expectedPrize += (rollFee * 40n) / 100n;
      const winnerEvents = gameEvents.filter(event => event.name === "Winner");

      if (roll <= 5n) {
        sawWinner = true;
        expect(winnerEvents).to.have.length(1);
        expect(winnerEvents[0].args.winner).to.equal(player.address);
        expect(winnerEvents[0].args.amount).to.equal(expectedPrize);

        expectedBalance -= expectedPrize;
        expectedPrize = (expectedBalance * 10n) / 100n;
      } else {
        sawLosingRoll = true;
        expect(winnerEvents).to.have.length(0);
      }

      expect(await diceGame.prize()).to.equal(expectedPrize);
      expect(await ethers.provider.getBalance(diceGameAddress)).to.equal(expectedBalance);
    }

    expect(sawWinner).to.equal(true);
    expect(sawLosingRoll).to.equal(true);
  });

  it("reverts when the payment is below the minimum without changing state", async function () {
    await expect(diceGame.connect(player).rollTheDice({ value: rollFee - 1n }))
      .to.be.revertedWithCustomError(diceGame, "NotEnoughEther");

    expect(await diceGame.nonce()).to.equal(0n);
    expect(await diceGame.prize()).to.equal(initialBalance / 10n);
    expect(await ethers.provider.getBalance(await diceGame.getAddress())).to.equal(initialBalance);
  });
});
