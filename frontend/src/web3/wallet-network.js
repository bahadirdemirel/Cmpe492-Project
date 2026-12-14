import { Contract } from 'ethers'

// Local chains may share both chain ID and contract address. Compare the
// deployment epoch before reading balances or sending a wallet transaction.
export async function assertWalletDeployment(provider, referenceProvider, { chainId, address, abi, rpcUrl }) {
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
  return contract
}
