import { createContext, useContext } from 'react'

export const WalletContext = createContext(null)

export function useWallet() {
  const context = useContext(WalletContext)
  if (!context) throw new Error('useWallet must be used inside <WalletProvider>')
  return context
}

/** Turns MetaMask / ethers / API errors into a sentence for the UI. */
export function describeError(err) {
  if (err?.code === 'ACTION_REJECTED' || err?.code === 4001 || err?.info?.error?.code === 4001) {
    return 'You rejected the request in MetaMask.'
  }
  switch (err?.revert?.name) {
    case 'VotingClosed': return 'That voting window has closed. Refresh and vote in the next round.'
    case 'CapacityReached': return 'This voting round reached its candidate or voter limit.'
    case 'InvalidSong': return 'This song cannot enter that slot. Check its duration and deployment.'
    case 'InvalidListen': return 'This listen was already paid. Check the saved transaction.'
    case 'InvalidDelegation': return 'The voting mandate is missing, expired or belongs to another delegate. Check the owner and expiry.'
    case 'DelegationLimitExceeded': return 'This purchase exceeds the owner’s remaining delegated votes for this round.'
    case 'SongCoolingDown': return `This song can receive votes again in round #${err.revert.args[0]}.`
    case 'RoundNotReady': return 'That round is not ready, or another keeper already processed it. Refresh the data.'
    case 'FaucetCooldownActive': {
      const at = new Date(Number(err.revert.args[0]) * 1000)
      return `You already claimed today. Try again after ${at.toLocaleString()}.`
    }
    case 'ERC20InsufficientBalance':
      return 'Not enough JukeCoin. Claim some from the faucet first.'
  }
  return err?.shortMessage || err?.message || 'Something went wrong.'
}
