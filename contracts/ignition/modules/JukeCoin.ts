import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("JukeCoinModule", (m) => {
  const windowSeconds = m.getParameter("windowSeconds", 600);
  const repeatCooldownRounds = m.getParameter("repeatCooldownRounds", 1);
  const jukeCoin = m.contract("CommunityJukebox", [windowSeconds, repeatCooldownRounds]);
  return { jukeCoin };
});
