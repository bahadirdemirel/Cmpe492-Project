import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { apiRequest } from '../api/client.js'
import { useAuth } from '../auth/auth-context.js'
import JukeboxPage from './JukeboxPage.jsx'

export default function SharedPlaylistPage() {
  const { token } = useParams()
  const { user, restoring } = useAuth()
  const [playlist, setPlaylist] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    apiRequest(`/shared/playlists/${token}/`, { signal: controller.signal }).then(setPlaylist)
      .catch(err => { if (err.name !== 'AbortError') setError(err.status === 404 ? 'This playlist is private or no longer available.' : err.message) })
    return () => controller.abort()
  }, [token])
  if (playlist && user && !error) return <JukeboxPage key={token} sharedPlaylist={playlist} />
  return <main className="library shared-playlist">
    <Link to="/dashboard">← Open Jukebox</Link>
    {error && <p className="field-error" role="alert">{error}</p>}
    {playlist ? <>
      <h1>{playlist.title}</h1><p className="muted">Shared by {playlist.owner} · {playlist.songs.length} tracks</p>
      <p>{restoring ? 'Restoring your session…' : <Link to="/login" state={{ from: { pathname: `/playlist/${token}` } }}>Sign in to listen or buy votes for the global broadcast</Link>}</p>
      <ol className="track-list">{playlist.songs.map(song => <li className="track" key={song.id}>
        <div className="track-info"><strong>{song.title}</strong><span className="muted">{song.artist}</span></div>
      </li>)}</ol>
    </> : !error && <p>Loading playlist…</p>}
  </main>
}
