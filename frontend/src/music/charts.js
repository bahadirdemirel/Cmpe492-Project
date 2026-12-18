// Delegated votes are a subset of votes, never an extra score multiplier.
// Charts use paid listens and recency as tie-breakers; broadcast order stays vote-only.
const compare = (a, b) => b.votes - a.votes || b.listens - a.listens || b.registeredAt - a.registeredAt || a.id - b.id

export function rankSongs(entries) {
  return entries.filter(item => item.votes > 0 || item.listens > 0).sort(compare)
}

export function rankOwners(entries) {
  const owners = new Map()
  for (const item of rankSongs(entries)) {
    const address = item.song.uploader_address.toLowerCase()
    const owner = owners.get(address) || { address, id: item.id, votes: 0, delegated: 0, listens: 0, registeredAt: 0, tracks: 0 }
    owner.votes += item.votes; owner.delegated += item.delegated; owner.listens += item.listens; owner.tracks++
    owner.registeredAt = Math.max(owner.registeredAt, item.registeredAt)
    owner.id = Math.min(owner.id, item.id)
    owners.set(address, owner)
  }
  return [...owners.values()].sort(compare)
}
