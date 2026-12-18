import { parseEther } from "viem";
import { artifacts, deployScript } from "../rocketh/deploy.js";

/**
 * Deploys "Balloons" and "DEX".
 *
 * On localhost, the deployer account is the one that comes with Hardhat, which is already funded.
 *
 * When deploying to live networks (e.g `yarn deploy --network sepolia`), the deployer account
 * should have sufficient balance to pay for the gas fees for contract creation.
 *
 * You can generate a random account with `yarn generate` which will fill DEPLOYER_PRIVATE_KEY_ENCRYPTED
 * in the .env file (used in hardhat.config.ts).
 * Run `yarn account` to check the deployer balance on every network.
 */
export default deployScript(
  async ({ deploy, execute, read, namedAccounts }) => {
    const { deployer } = namedAccounts;

    const balloons = await deploy("Balloons", {
      account: deployer,
      artifact: artifacts.Balloons,
      args: [],
    });

    const dex = await deploy("DEX", {
      account: deployer,
      artifact: artifacts.DEX,
      args: [balloons.address],
    });

    // Seed only on explicit request, once per pool. Never default to 5 ETH.
    const seed = process.env.DEX_SEED_ETH;
    if (!seed) return;
    const existing = await read(dex, { functionName: "totalLiquidity" });
    if (existing !== 0n) return;

    const value = parseEther(seed);
    if (value <= 0n) throw new Error("DEX_SEED_ETH must be positive");
    const tokens = parseEther("5");
    await execute(balloons, { functionName: "approve", args: [dex.address, tokens], account: deployer });
    await execute(dex, { functionName: "init", args: [tokens], value, account: deployer });
  },
  { tags: ["Balloons", "DEX"] },
);