import { createContext, useContext } from 'react'
import { Interface } from 'ethers'
import { CHAIN_ID, JUKECOIN_ABI } from './config.js'

const errors = new Interface(JUKECOIN_ABI)

function findRevert(error) {
  const pending = [error], visited = new Set()
  for (let checked = 0; pending.length && checked < 40; checked++) {
    const value = pending.shift()
    if (typeof value === 'string') {
      try { const parsed = errors.parseError(value); if (parsed) return parsed } catch { /* Not revert bytes. */ }
    } else if (value && typeof value === 'object' && !visited.has(value)) {
      visited.add(value)
      if (value.revert?.name) return value.revert
      for (const nested of [value.data, value.error, value.originalError, value.cause, value.info, value.result, value.return]) {
        if (nested !== undefined && nested !== null) pending.push(nested)
      }
    }
  }
  return null
}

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
  const rpcMessage = [err?.message, err?.shortMessage, err?.error?.message, err?.info?.error?.message,
    err?.info?.error?.data?.message, err?.info?.error?.data?.originalError?.message].filter(Boolean).join('\n')
  if (CHAIN_ID === 31337 && /nonce too high/i.test(rpcMessage)) {
    return 'MetaMask has an outdated transaction nonce for this demo chain. Select the demo network, then Settings → Developer tools → Delete activity and nonce data. Clear the app’s unsigned action and start a fresh transaction.'
  }
  const revert = findRevert(err)
  switch (revert?.name) {
    case 'VotingClosed': return 'That voting window has closed. Refresh and vote in the next round.'
    case 'SongUnavailable': return 'This song plays in the round right before, so it cannot play again straight away. Vote for it in a later round.'
    case 'CapacityReached': return 'This voting round reached its candidate or voter limit.'
    case 'InvalidSong': return 'This song is not on this deployment. Refresh the library.'
    case 'InvalidMetadata': return 'Check the song: it needs a public https:// audio link, a title, and a length between 15 seconds and 5 minutes.'
    case 'InvalidListen': return 'This listen was already paid. Check the saved transaction.'
    case 'InvalidDelegation': return 'The voting mandate is missing, expired or belongs to another delegate. Check the owner and expiry.'
    case 'DelegationLimitExceeded': return 'This purchase exceeds the owner’s remaining delegated votes for this round.'
    case 'GoldenVoteTaken': return 'Someone else already used the Golden Vote for this round. Your JUKE was not charged.'
    case 'GoldenVoteCooldown': return 'You used the Golden Vote in the round before. Skip one round, then you can use it again.'
    case 'RoundNotReady': return 'That round is not ready, or another keeper already processed it. Refresh the data.'
    case 'FaucetCooldownActive': {
      const at = new Date(Number(revert.args[0]) * 1000)
      return `You already claimed today. Try again after ${at.toLocaleString()}.`
    }
    case 'ERC20InsufficientBalance':
      return 'Not enough JukeCoin. Claim some from the faucet first.'
  }
  return err?.shortMessage || err?.message || 'Something went wrong.'
}
