import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Deploys CommunityJukebox (which includes the JukeCoin token). Rounds are three songs long,
// so there is no interval parameter: a round lasts as long as its three tracks.
export default buildModule("JukeCoinModule", (m) => {
  const treasury = m.getParameter<string>("treasuryAddress");
  const jukeCoin = m.contract("CommunityJukebox", [treasury]);
  return { jukeCoin };
});
