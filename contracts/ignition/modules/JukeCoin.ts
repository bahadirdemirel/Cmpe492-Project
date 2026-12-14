import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("JukeCoinModule", (m) => {
  const windowSeconds = m.getParameter("windowSeconds", 600);
  const jukeCoin = m.contract("CommunityJukebox", [windowSeconds]);
  return { jukeCoin };
});
