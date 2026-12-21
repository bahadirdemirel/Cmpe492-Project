import { parseUnits } from 'ethers'

export function parseInvite(value, origin) {
  let code = value.trim()
  if (/^https?:\/\//i.test(code)) {
    const url = new URL(code)
    if (url.origin !== origin || url.search || url.hash || url.username || url.password) throw new Error('Use an invitation link from this application.')
    const match = url.pathname.match(/^\/local\/join\/([^/]+)\/?$/)
    if (!match) throw new Error('Use a local jukebox invitation link.')
    code = decodeURIComponent(match[1])
  }
  code = code.toUpperCase().replace(/[-\s]/g, '')
  if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{16}$/.test(code)) throw new Error('Enter the 16-character invitation code or its full link.')
  return code
}

export function roomConfiguration(ids, inputs, library) {
  const tracks = Number(inputs.tracksPerRound), cap = Number(inputs.maxVotes)
  let price
  if (!/^\d+$/.test(String(inputs.votePrice))) throw new Error('Use a whole JUKE vote price, or 0 for free voting.')
  try { price = parseUnits(inputs.votePrice, 18) } catch { throw new Error('Enter a valid JUKE vote price.') }
  if (price > (1n << 128n) - 1n) throw new Error('The JUKE vote price is too large.')
  if (!Number.isInteger(tracks) || tracks < 1 || tracks > 5 || !Number.isInteger(cap) || cap < 1 || cap > 1000) throw new Error('Use 1–5 tracks per round and a 1–1000 vote cap.')
  if (new Set(ids).size !== ids.length || ids.length > 50 || ids.length < tracks * (inputs.allowRepeats ? 1 : 2)) throw new Error('Choose enough different songs: at least twice the round size when repeats are disabled, and at most 50.')
  if (ids.some(id => !library.some(song => song.onchain_id === id))) throw new Error('Choose songs from this deployment’s library.')
  if (tracks === 1 && ids.some(id => library.find(song => song.onchain_id === id).duration <= 15)) throw new Error('One-track rounds need songs longer than 15 seconds.')
  return { playlist: ids, rules: [price.toString(), cap, tracks, Boolean(inputs.votingEnabled), Boolean(inputs.allowRepeats)] }
}
