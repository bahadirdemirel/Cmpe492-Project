/** Profile ownership follows the linked wallet, independently of MetaMask's selected account. */
export function ownedSongIds(songs, address) {
  if (!address) return []
  const owner = address.toLowerCase()
  return [...songs].filter(song => song.uploader_address?.toLowerCase() === owner).map(song => song.id)
}
