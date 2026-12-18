import hardhatToolboxMochaEthersPlugin from "@nomicfoundation/hardhat-toolbox-mocha-ethers";
import { configVariable, defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [hardhatToolboxMochaEthersPlugin],
  solidity: {
    profiles: {
      // The optimizer keeps CommunityJukebox under the 24 KB contract size limit.
      default: {
        version: "0.8.28",
        settings: {
          optimizer: { enabled: true, runs: 200 },
        },
      },
      production: {
        version: "0.8.28",
        settings: {
          optimizer: { enabled: true, runs: 200 },
        },
      },
    },
  },
  networks: {
    // `hardhat node`: every transaction mines its own block. Without this, blocks sent in the same
    // second each take a later timestamp and the chain clock runs ahead of real time, which would
    // shift round starts and the voting cutoff away from what listeners hear.
    node: {
      type: "edr-simulated",
      chainType: "l1",
      allowBlocksWithSameTimestamp: true,
    },
    hardhatMainnet: {
      type: "edr-simulated",
      chainType: "l1",
    },
    // Secrets are read lazily, so this only needs to be set when you deploy to Sepolia.
    // Store them with: npx hardhat keystore set SEPOLIA_RPC_URL (and SEPOLIA_PRIVATE_KEY)
    sepolia: {
      type: "http",
      chainType: "l1",
      url: configVariable("SEPOLIA_RPC_URL"),
      accounts: [configVariable("SEPOLIA_PRIVATE_KEY")],
    },
  },
});
