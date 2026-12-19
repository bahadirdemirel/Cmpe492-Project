import { buildModule } from '@nomicfoundation/hardhat-ignition/modules';

export default buildModule('LocalJukeboxModule', (m) => {
  const registry = m.getParameter<string>('registryAddress');
  const treasury = m.getParameter<string>('treasuryAddress');
  const admissionSigner = m.getParameter<string>('admissionSignerAddress');
  const localJukebox = m.contract('LocalJukebox', [registry, treasury, admissionSigner]);
  return { localJukebox };
});
