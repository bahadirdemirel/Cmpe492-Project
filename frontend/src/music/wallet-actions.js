const events = { registerSong: 'SongRegistered', listen: 'ListenPaid', vote: 'VotesPurchased',
  voteFor: 'DelegatedVotesPurchased', setVotingDelegate: 'VotingDelegateSet', registerSunoSong: 'SunoSongRegistered',
  voteBatch: 'BatchVotesPurchased', voteBatchFor: 'BatchVotesPurchased', goldenVote: 'GoldenVotePurchased' }

export function parseAction(value) {
  try {
    const action = JSON.parse(value)
    if (!action || !events[action.method] || action.event !== events[action.method] || !Array.isArray(action.args) ||
      !/^0x[0-9a-f]{40}$/i.test(action.wallet) || (action.hash && !/^0x[0-9a-f]{64}$/i.test(action.hash))) return null
    return action
  } catch { return null }
}

export async function executeAction(action, { send, save, receipt, step }) {
  let current = action
  if (!current.hash) {
    step('Confirm the transaction in MetaMask…')
    await send(current.method, current.args, async hash => {
      current = { ...current, hash }
      await save(current)
      step('Waiting for the blockchain…')
    })
  }
  step('Reading the on-chain result…')
  return receipt(current.hash, current.event, current.wallet, current)
}

export function actionEvent(method) { return events[method] }
