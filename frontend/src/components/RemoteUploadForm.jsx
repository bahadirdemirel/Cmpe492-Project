import { useState } from 'react'

export function RemoteUploadForm({ busy, canPay, submit }) {
  const [url, setUrl] = useState('')
  const [checkedUrl, setCheckedUrl] = useState('')
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [durationMs, setDurationMs] = useState(null)
  const [error, setError] = useState('')
  function inspect() {
    setError(''); setDurationMs(null)
    try {
      const parsed = new URL(url.trim())
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
          ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) throw new Error('Use a public HTTPS audio-file URL without credentials.')
      setUrl(parsed.href); setCheckedUrl(parsed.href)
    } catch (err) { setError(err.message) }
  }
  return <section className="panel"><h1>Register a music URL · 0.01 JUKE</h1>
    <p className="muted section-help">Audio remains on its original host. The URL, title, duration and uploader wallet are registered on-chain. Use a stable public audio-file URL, not a video or streaming-service page.</p>
    <form className="stack-form" onSubmit={event => {
      event.preventDefault(); setError('')
      if (!title.trim()) { setError('Enter a song title.'); return }
      if (checkedUrl !== url.trim() || !durationMs) { setError('Check the audio URL first.'); return }
      if (new TextEncoder().encode(title).length > 200 || new TextEncoder().encode(artist).length > 200) { setError('Title and artist may each use at most 200 UTF-8 bytes.'); return }
      submit({ url: checkedUrl, title: title.trim(), artist: artist.trim(), durationMs })
    }}>
      <label>Public audio URL<input type="url" required value={url} onChange={event => { setUrl(event.target.value); setDurationMs(null) }} /></label>
      <button type="button" className="button" disabled={busy || !url.trim()} onClick={inspect}>Check audio URL</button>
      {checkedUrl && <audio key={checkedUrl} src={checkedUrl} preload="metadata" onLoadedMetadata={event => {
        const seconds = event.currentTarget.duration
        if (!Number.isFinite(seconds) || seconds < 0.5 || seconds > 3600) { setError('Use a finite audio recording between 0.5 seconds and one hour.'); return }
        setDurationMs(Math.ceil(seconds * 1000)); setError('')
      }} onError={() => { setDurationMs(null); setError('This URL could not be loaded as audio. Check that it is public and directly playable.') }} />}
      {durationMs && <p>Detected duration: {(durationMs / 1000).toFixed(2)} seconds</p>}
      <label>Title<input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Artist<input maxLength={200} value={artist} onChange={event => setArtist(event.target.value)} /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button accent" disabled={busy || !canPay || !durationMs || checkedUrl !== url.trim()}>Register URL from wallet</button>
    </form>
    <p className="muted section-help">Public URLs remain directly accessible outside this app. Payment controls playback in this interface; it cannot make a public external URL private.</p>
  </section>
}
