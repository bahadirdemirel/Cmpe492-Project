// Pure helpers for the three-song round screens (tested in tests/rounds.test.js).

/** "1 vote", "2 votes". */
export const plural = (count, word) => `${count} ${word}${Number(count) === 1 ? '' : 's'}`

/** 83 → "1:23" */
export function formatClock(seconds) {
  const value = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`
}

/** Track lengths and player times: 83 → "01:23"; missing or negative values → "00:00". */
export function mmss(value) {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

/** Where the voting window stands at `now` (ms): before the start, open, or closed for the break. */
export function votingPhase(voting, now) {
  if (!voting?.id) return { phase: 'idle', secondsLeft: 0 }
  if (now < voting.closesAt) return { phase: 'open', secondsLeft: (voting.closesAt - now) / 1000 }
  return { phase: 'closed', secondsLeft: Math.max(0, (voting.startsAt - now) / 1000) }
}

/** Most votes first; ties keep the first paid vote's order, like the contract. */
export function rankCandidates(candidates) {
  return candidates.map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.votes - a.item.votes || a.index - b.index).map(entry => entry.item)
}

/** The contract's projected next round, labelled: the first `voted` places came from votes, the rest from the line. */
export function labelProjection(projected, voted) {
  return projected.map((id, index) => ({ id, source: index < voted ? 'voted' : 'default' }))
}

/** One activity feed sentence. `name(address)` returns a username or a short address; `title(id)` a song title. */
export function describeActivity(event, name, title) {
  switch (event.kind) {
    case 'vote': return `${name(event.actor)} voted ${event.quantity}× for ${title(event.songId)}`
    case 'delegated': return `${name(event.delegate)} voted ${event.quantity}× for ${title(event.songId)} on behalf of ${name(event.actor)}`
    case 'listen': return `${name(event.actor)} listened to ${title(event.songId)}`
    case 'upload': return `${name(event.actor)} uploaded ${title(event.songId)}`
    case 'round': return `Round #${event.roundId} is fixed: ${event.selected.map(title).join(', ')}`
    case 'refund': return `${name(event.actor)} got a refund for ${title(event.songId)} (round #${event.roundId})`
    case 'paid': return `${name(event.actor)} earned the votes for ${title(event.songId)} (round #${event.roundId})`
    case 'start': return `The broadcast started: round #1 plays ${event.selected.map(title).join(', ')}`
    default: return 'RadioJuke activity'
  }
}

/** "5 s ago", "2 min ago" */
export function ago(thenMs, nowMs) {
  const seconds = Math.max(0, Math.round((nowMs - thenMs) / 1000))
  return seconds < 60 ? `${seconds} s ago` : `${Math.floor(seconds / 60)} min ago`
}
