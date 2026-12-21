import { Contract } from 'ethers'

// Local chains may share both chain ID and contract address. Compare the
// deployment epoch before reading balances or sending a wallet transaction.
export async function assertCurrentFees(contract, fees) {
  try {
    const [supported, ...values] = await Promise.all([contract.supportsRevenueDistribution(), ...Object.keys(fees).map(name => contract[name]())])
    if (supported && values.every((value, index) => value === Object.values(fees)[index])) return
  } catch { /* An older deployment cannot enforce the current prices and recipients. */ }
  throw new Error('This deployment uses an older payment model. Deploy the current contracts and refresh the application configuration before paying.')
}

export async function assertWalletDeployment(provider, referenceProvider, { chainId, address, abi, rpcUrl, fees }) {
  const [network, referenceNetwork] = await Promise.all([provider.getNetwork(), referenceProvider.getNetwork()])
  if (referenceNetwork.chainId !== BigInt(chainId)) throw new Error('The application RPC has the wrong chain ID. Check the demo configuration.')
  if (network.chainId !== BigInt(chainId)) throw new Error('Switch MetaMask to the configured demo network.')
  const reference = new Contract(address, abi, referenceProvider)
  let expectedEpoch
  try { expectedEpoch = await reference.epoch() }
  catch { throw new Error(`Cannot read the configured demo at ${rpcUrl}. Check that the demo services are running.`) }
  const contract = new Contract(address, abi, provider)
  let walletEpoch
  try { walletEpoch = await contract.epoch() } catch { /* Missing or different contract on the wallet RPC. */ }
  if (walletEpoch !== expectedEpoch) {
    throw new Error(`MetaMask is not connected to this demo deployment. Set the selected network’s Default RPC URL to ${rpcUrl} (chain ID ${chainId}), then refresh this page.`)
  }
  if (fees) await assertCurrentFees(contract, fees)
  return contract
}
