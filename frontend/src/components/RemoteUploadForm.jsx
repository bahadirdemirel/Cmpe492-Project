import { useEffect, useRef, useState } from 'react'
import { isDriveAudioUrl, parseAudioUrl, parseSunoUrl, songLengthProblem } from '../music/sources.js'
import { MAX_SONG_SECONDS, MIN_SONG_SECONDS } from '../web3/config.js'
import { playableAudioUrl } from '../music/audio-source.js'

export function RemoteUploadForm({ busy, canPay, submit, inspectSuno, supportsSunoImport = false }) {
  const [mode, setMode] = useState('audio')
  const [url, setUrl] = useState('')
  const [sunoUrl, setSunoUrl] = useState('')
  const [source, setSource] = useState(null)
  const [probe, setProbe] = useState(null)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [durationMs, setDurationMs] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [lookingUp, setLookingUp] = useState(false)
  const attempt = useRef(0), lookup = useRef(null)
  useEffect(() => () => lookup.current?.abort(), [])

  function clearProbe() { ++attempt.current; setProbe(null); setDurationMs(null) }
  function changeMode(next) {
    lookup.current?.abort(); setLookingUp(false); setMode(next); setSource(null)
    setUrl(''); setSunoUrl(''); setTitle(''); setArtist(''); setError(''); setNotice(''); clearProbe()
  }
  function inspectAudio() {
    setError(''); clearProbe()
    try {
      const checked = parseAudioUrl(url)
      setUrl(checked); setProbe({ url: checked, id: attempt.current })
      if (isDriveAudioUrl(checked)) setNotice('Google Drive link converted. Audio streams from Drive without saving an audio file on the server.')
    } catch (err) { setError(err.message) }
  }
  async function loadSuno() {
    lookup.current?.abort()
    const controller = new AbortController(); lookup.current = controller
    setError(''); setNotice(''); setSource(null); setLookingUp(true); clearProbe()
    try {
      const parsed = parseSunoUrl(sunoUrl)
      let result
      try { result = await inspectSuno(parsed.url, controller.signal) }
      catch (err) {
        if (err.name === 'AbortError' || parsed.short || err.status === 400 || err.status === 401 || err.status === 429) throw err
        result = { ...parsed, warning: 'Metadata lookup is unavailable. Enter title and artist manually, then check the playable audio URL.' }
      }
      if (controller.signal.aborted) return
      if (result.short) {
        setNotice('Suno did not resolve this short link. Open it on Suno and paste the full /song/ address from the browser here.')
        return
      }
      const resolved = parseSunoUrl(result.url)
      setSource(resolved); setSunoUrl(resolved.url)
      if (result.title) setTitle(result.title)
      if (result.artist) setArtist(result.artist)
      if (result.audio_url) {
        const audioUrl = parseAudioUrl(result.audio_url)
        setUrl(audioUrl); setProbe({ url: audioUrl, id: attempt.current })
      }
      setNotice(result.warning || 'Suno source loaded. Check a direct playable audio URL for this same song before registration.')
    } catch (err) { if (err.name !== 'AbortError') setError(err.message) }
    finally { if (!controller.signal.aborted) setLookingUp(false) }
  }
  const working = busy || lookingUp
  const checked = durationMs && probe?.url === url.trim()
  return <section className="panel"><h1>Register music · 0.01 JUKE</h1>
    <div className="toolbar" role="group" aria-label="Upload source">
      <button type="button" className={`button ${mode === 'audio' ? 'accent' : ''}`} aria-pressed={mode === 'audio'} disabled={busy} onClick={() => changeMode('audio')}>Audio URL</button>
      <button type="button" className={`button ${mode === 'suno' ? 'accent' : ''}`} aria-pressed={mode === 'suno'} disabled={busy} onClick={() => changeMode('suno')}>Upload from Suno</button>
    </div>
    <p className="muted section-help">Audio stays on its original host. Registration costs 0.01 JUKE once, paid from your wallet.</p>
    <p className="notice">Songs must be between {MIN_SONG_SECONDS} seconds and {MAX_SONG_SECONDS / 60} minutes long. The length is checked before you pay. New songs join the end of the rotation line.</p>
    <p className="muted section-help">Google Drive audio files smaller than 20 MB are supported. Share the file as Anyone with the link → Viewer, then check the URL below.</p>
    {mode === 'suno' && <>
      <p className="notice">Add a Suno song link and a playable audio URL for the same song. The Suno link preserves its source; the audio URL lets the global jukebox play and synchronize it automatically.</p>
      {!supportsSunoImport && <p className="field-error">This deployment needs the updated contract for Suno registration. Audio URL registration remains available.</p>}
      <div className="stack-form"><label>Suno song or share link<input type="url" aria-label="Suno song link" value={sunoUrl} placeholder="https://suno.com/song/… or https://suno.com/s/…"
        onChange={event => { lookup.current?.abort(); setLookingUp(false); setSunoUrl(event.target.value); setSource(null); setNotice(''); clearProbe() }} /></label>
        <div className="toolbar"><button type="button" className="button" disabled={working || !sunoUrl.trim()} onClick={loadSuno}>{lookingUp ? 'Loading Suno…' : 'Load Suno song'}</button>
          {(() => { try { const safe = parseSunoUrl(sunoUrl); return <a href={safe.url} target="_blank" rel="noreferrer">Open on Suno ↗</a> } catch { return null } })()}
        </div>
      </div>
      {source && <iframe className="suno-preview" src={source.embedUrl} title="Suno song preview" height="180" width="100%" loading="lazy" allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />}
      <p className="muted">Suno may require its own sign-in for preview. A Suno page or blob URL cannot replace the playable audio URL. Downloading an MP3 alone does not create a public URL.</p>
    </>}
    {notice && <p className="section-help" role="status">{notice}</p>}
    <form className="stack-form" onSubmit={event => {
      event.preventDefault(); setError('')
      if (!title.trim()) { setError('Enter a song title.'); return }
      if (!checked) { setError('Check the playable audio URL first.'); return }
      if (mode === 'suno' && (!source || !supportsSunoImport)) { setError('Load a Suno song and use a contract that supports Suno registration.'); return }
      if (new TextEncoder().encode(title).length > 200 || new TextEncoder().encode(artist).length > 200) { setError('Title and artist may each use at most 200 UTF-8 bytes.'); return }
      submit({ url: probe.url, sourceUrl: mode === 'suno' ? source.url : '', title: title.trim(), artist: artist.trim(), durationMs })
    }}>
      <label>{mode === 'suno' ? 'Playable audio URL for this Suno song' : 'Public audio URL'}<input type="url" required disabled={working} value={url} onChange={event => { setUrl(event.target.value); clearProbe() }} /></label>
      <button type="button" className="button" disabled={working || !url.trim()} onClick={inspectAudio}>Check audio URL</button>
      {probe && <audio key={probe.id} src={playableAudioUrl(probe.url)} preload="metadata" onLoadedMetadata={event => {
        if (probe.id !== attempt.current) return
        const seconds = event.currentTarget.duration
        const problem = songLengthProblem(seconds)
        if (problem) { setDurationMs(null); setError(problem); return }
        setDurationMs(Math.ceil(seconds * 1000)); setError('')
      }} onError={() => { if (probe.id === attempt.current) { setDurationMs(null); setError('This URL could not be loaded as audio. Use a public, directly playable audio URL.') } }} />}
      {durationMs && <p>Detected length: {(durationMs / 1000).toFixed(1)} seconds · fits the {MIN_SONG_SECONDS} s – {MAX_SONG_SECONDS / 60} min rule</p>}
      <label>Title<input required disabled={working} maxLength={200} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Artist<input disabled={working} maxLength={200} value={artist} onChange={event => setArtist(event.target.value)} /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button accent" disabled={working || !canPay || !checked || (mode === 'suno' && (!source || !supportsSunoImport))}>{mode === 'suno' ? 'Register Suno song from wallet' : 'Register URL from wallet'}</button>
    </form>
    <p className="muted section-help">Public audio URLs remain accessible outside this app. Both registration modes use the same listening payments, voting and refunds.</p>
  </section>
}
