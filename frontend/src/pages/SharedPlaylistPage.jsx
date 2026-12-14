import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { apiRequest } from '../api/client.js'

export default function SharedPlaylistPage() {
  const { token } = useParams()
  const [playlist, setPlaylist] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    apiRequest(`/shared/playlists/${token}/`, { signal: controller.signal }).then(setPlaylist)
      .catch(err => { if (err.name !== 'AbortError') setError(err.status === 404 ? 'This playlist is private or no longer available.' : err.message) })
    return () => controller.abort()
  }, [token])
  return <main className="library shared-playlist">
    <Link to="/dashboard">← Open Jukebox</Link>
    {error && <p className="field-error" role="alert">{error}</p>}
    {playlist ? <>
      <h1>{playlist.title}</h1><p className="muted">Shared by {playlist.owner} · {playlist.songs.length} tracks</p>
      <ol className="track-list">{playlist.songs.map(song => <li className="track" key={song.id}>
        <div className="track-info"><strong>{song.title}</strong><span className="muted">{song.artist}</span></div>
      </li>)}</ol>
    </> : !error && <p>Loading playlist…</p>}
  </main>
}
