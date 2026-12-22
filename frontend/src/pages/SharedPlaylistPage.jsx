import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { apiRequest } from '../api/client.js'
import { useAuth } from '../auth/auth-context.js'
import { LogoMark } from '../components/ui.jsx'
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
  return <main className="shared-playlist">
    <Link to="/dashboard" className="brand-button"><LogoMark /><span className="brand-name">RadioJuke</span><span className="brand-sub">Community Radio</span></Link>
    {error && <p className="field-error" role="alert">{error}</p>}
    {playlist ? <>
      <div><h1>{playlist.title}</h1><p className="card-help">Shared by {playlist.owner} · {playlist.songs.length} tracks</p></div>
      <p>{restoring ? 'Restoring your session…' : <Link className="btn primary" to="/login" state={{ from: { pathname: `/playlist/${token}` } }}>Sign in to listen and vote</Link>}</p>
      <div className="card flush"><ol className="track-rows">{playlist.songs.map(song => <li className="track-row" key={song.id}>
        <div className="col-main"><strong className="track-name">{song.title}</strong><span className="track-meta">{song.artist || 'Unknown artist'}</span></div>
      </li>)}</ol></div>
    </> : !error && <p className="card-help">Loading playlist…</p>}
  </main>
}
