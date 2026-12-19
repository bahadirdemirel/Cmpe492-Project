import { VOTE_PRICE } from '../web3/config.js'

export function draftQuote(entries, { songs, roundId, targetRound, open, blocked = [], balance, remaining, candidates = [] }) {
  if (!roundId || !open) throw new Error('Voting is closed. Keep the draft and review it when the next round opens.')
  if (targetRound !== roundId) throw new Error('The voting round changed. Review and target the new round explicitly.')
  if (!entries.length || entries.length > 24 || new Set(entries.map(row => row.id)).size !== entries.length) throw new Error('Choose 1–24 different favorite songs.')
  for (const row of entries) {
    if (!songs.some(song => song.onchain_id === row.id && song.is_favorite)) throw new Error('Every selected song must still be in your favorites on this deployment.')
    if (blocked.includes(row.id)) throw new Error('A selected song cannot repeat in this round. Remove it or keep the draft for a later round.')
    if (!Number.isSafeInteger(Number(row.quantity)) || Number(row.quantity) < 1 || Number(row.quantity) > 1000) throw new Error('Use 1–1000 votes for each song.')
  }
  if (new Set([...candidates, ...entries.map(row => row.id)]).size > 24) throw new Error('This draft exceeds the round’s candidate capacity.')
  const votes = entries.reduce((sum, row) => sum + Number(row.quantity), 0)
  const cost = BigInt(votes) * VOTE_PRICE
  if (balance != null && balance < cost) throw new Error('The paying wallet does not have enough JUKE for this draft.')
  if (remaining != null && votes > remaining) throw new Error('The whole draft exceeds the owner’s remaining delegated vote allowance.')
  return { ids: entries.map(row => row.id), quantities: entries.map(row => Number(row.quantity)), votes, cost }
}

export function readDraft(value) {
  try {
    const draft = JSON.parse(value)
    if (!draft || !Number.isSafeInteger(draft.round) || !Array.isArray(draft.entries) || draft.entries.length > 24 ||
      draft.entries.some(row => !Number.isSafeInteger(row.id) || row.id < 1 || !['string', 'number'].includes(typeof row.quantity))) return null
    return draft
  } catch { return null }
}
