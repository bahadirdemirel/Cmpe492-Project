import { useEffect, useRef, useState } from 'react'
import { isDriveAudioUrl, parseAudioUrl, parseSunoUrl, songLengthProblem } from '../music/sources.js'
import { MAX_SONG_SECONDS, MIN_SONG_SECONDS } from '../web3/config.js'
import { playableAudioUrl } from '../music/audio-source.js'
import { CheckIcon } from './ui.jsx'

const STATUS_TEXT = { pass: 'Pass', fail: 'Fail', checking: 'Checking…', waiting: '—' }
const lengthText = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`

export function RemoteUploadForm({ busy, canPay, payProblem, submit, inspectSuno, supportsSunoImport = false, registered, onOpenLibrary }) {
  const [mode, setMode] = useState('audio')
  const [url, setUrl] = useState('')
  const [sunoUrl, setSunoUrl] = useState('')
  const [source, setSource] = useState(null)
  const [probe, setProbe] = useState(null)
  const [check, setCheck] = useState(null) // { link, audio, length, seconds, drive }
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [durationMs, setDurationMs] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [lookingUp, setLookingUp] = useState(false)
  const attempt = useRef(0), lookup = useRef(null)
  useEffect(() => () => lookup.current?.abort(), [])

  function clearProbe() { ++attempt.current; setProbe(null); setDurationMs(null); setCheck(null) }
  function startProbe(checked) {
    setUrl(checked); setProbe({ url: checked, id: attempt.current })
    setCheck({ link: 'pass', audio: 'checking', length: 'waiting', drive: isDriveAudioUrl(checked) })
  }
  function changeMode(next) {
    lookup.current?.abort(); setLookingUp(false); setMode(next); setSource(null)
    setUrl(''); setSunoUrl(''); setTitle(''); setArtist(''); setError(''); setNotice(''); clearProbe()
  }
  function inspectAudio() {
    setError(''); clearProbe()
    try { startProbe(parseAudioUrl(url)) }
    catch (err) { setCheck({ link: 'fail', audio: 'waiting', length: 'waiting' }); setError(err.message) }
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
      if (result.audio_url) startProbe(parseAudioUrl(result.audio_url))
      setNotice(result.warning || 'Suno source loaded. Check a direct playable audio URL for this same song before registration.')
    } catch (err) { if (err.name !== 'AbortError') setError(err.message) }
    finally { if (!controller.signal.aborted) setLookingUp(false) }
  }
  const working = busy || lookingUp
  const checked = Boolean(durationMs && probe?.url === url.trim())
  const sunoReady = mode !== 'suno' || (source && supportsSunoImport)
  const stepOneDone = checked && sunoReady
  const ready = stepOneDone && canPay
  const hint = !stepOneDone ? 'Complete step 1 to fill in the track details.'
    : !canPay ? payProblem : 'Audio verified. Ready to register.'
  const stepOneHint = !checked ? '' : !source ? 'Load the Suno song to finish step 1.'
    : 'This deployment needs the updated contract for Suno registration.'
  const rows = check ? [
    { label: check.drive ? 'Public https link · Google Drive link converted' : 'Public https link', status: check.link },
    { label: 'Plays as audio', status: check.audio },
    { label: `Length between ${MIN_SONG_SECONDS} s and ${MAX_SONG_SECONDS / 60} min${check.seconds ? ` · detected ${lengthText(check.seconds)}` : ''}`, status: check.length },
  ] : []

  return <section className="page narrow">
    <div><h1>Upload A Track</h1>
      <p className="card-help">Check your audio link, then fill in the details. Registration costs 10 JUKE once, paid from your wallet. New songs join the end of the rotation line.</p></div>

    {registered && <div className="success-banner" role="status">
      <span className="success-icon"><CheckIcon /></span>
      <div><strong>Track registered on-chain</strong><span>“{registered.title}” is in the library and at the end of the rotation line.</span></div>
      <button type="button" className="btn success" onClick={onOpenLibrary}>Open library →</button>
    </div>}

    <form className="card upload-card" onSubmit={event => {
      event.preventDefault(); setError('')
      if (!title.trim()) { setError('Enter a song title.'); return }
      if (!checked) { setError('Check the playable audio URL first.'); return }
      if (mode === 'suno' && (!source || !supportsSunoImport)) { setError('Load a Suno song and use a contract that supports Suno registration.'); return }
      if (new TextEncoder().encode(title).length > 200 || new TextEncoder().encode(artist).length > 200) { setError('Title and artist may each use at most 200 UTF-8 bytes.'); return }
      submit({ url: probe.url, sourceUrl: mode === 'suno' ? source.url : '', title: title.trim(), artist: artist.trim(), durationMs })
    }}>
      <div className="step">
        <div className="step-head"><span className="step-number cyan">1</span><h2>Audio Link Check</h2>
          {stepOneDone && <span className="step-done"><CheckIcon /> Done</span>}</div>
        <div className="segmented" role="group" aria-label="Upload source">
          <button type="button" className={mode === 'audio' ? 'on' : ''} aria-pressed={mode === 'audio'} disabled={busy} onClick={() => changeMode('audio')}>Audio URL</button>
          <button type="button" className={mode === 'suno' ? 'on' : ''} aria-pressed={mode === 'suno'} disabled={busy} onClick={() => changeMode('suno')}>From Suno</button>
        </div>
        {mode === 'suno' && <div className="suno-box">
          <p className="card-help">Add a Suno song link and a playable audio URL for the same song. The Suno link keeps its source; the audio URL lets the broadcast play it.</p>
          {!supportsSunoImport && <p className="field-error">This deployment needs the updated contract for Suno registration. Audio URL registration still works.</p>}
          <div className="input-row">
            <input type="url" aria-label="Suno song link" value={sunoUrl} placeholder="https://suno.com/song/… or https://suno.com/s/…"
              onChange={event => { lookup.current?.abort(); setLookingUp(false); setSunoUrl(event.target.value); setSource(null); setNotice(''); clearProbe() }} />
            <button type="button" className="btn" disabled={working || !sunoUrl.trim()} onClick={loadSuno}>{lookingUp ? 'Loading…' : 'Load Suno song'}</button>
          </div>
          {(() => { try { const safe = parseSunoUrl(sunoUrl); return <a className="small-link" href={safe.url} target="_blank" rel="noreferrer">Open on Suno ↗</a> } catch { return null } })()}
          {source && <iframe className="suno-preview" src={source.embedUrl} title="Suno song preview" height="180" width="100%" loading="lazy" allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />}
          <p className="card-help small">Suno may ask you to sign in for the preview. A Suno page or blob URL cannot replace the playable audio URL.</p>
        </div>}
        <label className="field-label">{mode === 'suno' ? 'Playable audio URL for this Suno song' : 'Public audio URL'}
          <div className="input-row">
            <input type="url" required disabled={working} value={url} placeholder="https://… (.mp3, .wav, .ogg or a shared Google Drive file)"
              onChange={event => { setUrl(event.target.value); clearProbe() }} />
            <button type="button" className="btn cyan" disabled={working || !url.trim()} onClick={inspectAudio}>Check audio URL</button>
          </div>
        </label>
        <p className="card-help small">Google Drive files under 20 MB work: share as “Anyone with the link → Viewer”. Audio stays on its original host.</p>
        {rows.length > 0 && <ul className="checklist">{rows.map(row => <li key={row.label} className={row.status}>
          <span>{row.label}</span><span className="check-status">{STATUS_TEXT[row.status]}</span></li>)}</ul>}
        {probe && <audio key={probe.id} src={playableAudioUrl(probe.url)} preload="metadata" onLoadedMetadata={event => {
          if (probe.id !== attempt.current) return
          const seconds = event.currentTarget.duration
          const problem = songLengthProblem(seconds)
          setCheck(current => ({ ...current, audio: 'pass', length: problem ? 'fail' : 'pass', seconds }))
          if (problem) { setDurationMs(null); setError(problem); return }
          setDurationMs(Math.ceil(seconds * 1000)); setError('')
        }} onError={() => {
          if (probe.id !== attempt.current) return
          setCheck(current => ({ ...current, audio: 'fail' })); setDurationMs(null)
          setError('This URL could not be loaded as audio. Use a public, directly playable audio URL.')
        }} />}
        {notice && <p className="card-help" role="status">{notice}</p>}
        {!stepOneDone && error && <p className="field-error" role="alert">{error}</p>}
        {!stepOneDone && stepOneHint && <p className="card-help small">{stepOneHint}</p>}
      </div>

      <div className="divider" />

      <fieldset className={`step ${stepOneDone ? '' : 'locked'}`} disabled={!stepOneDone} aria-describedby={stepOneDone ? undefined : 'step-two-lock'}>
        <div className="step-head"><span className="step-number purple">2</span><h2>Track Details</h2>
          {!stepOneDone && <span className="step-lock" id="step-two-lock">Locked until step 1 passes</span>}</div>
        <div className="form-grid">
          <label className="field-label">Song title<input required disabled={working} maxLength={200} value={title} placeholder="e.g. Aurora Drift" onChange={event => setTitle(event.target.value)} /></label>
          <label className="field-label">Artist name<input disabled={working} maxLength={200} value={artist} placeholder="e.g. Nova Pulse" onChange={event => setArtist(event.target.value)} /></label>
        </div>
        <p className="fee-line">Registration fee <strong>10 JUKE to the platform</strong> · listeners pay you 1 JUKE per paid listen, and votes for your song pay you when it plays.</p>
        {stepOneDone && error && <p className="field-error" role="alert">{error}</p>}
        <div className="submit-row">
          <span className={`submit-hint ${ready ? 'ok' : ''}`}>{hint}</span>
          <button className="btn primary" disabled={working || !ready}>{mode === 'suno' ? 'Register Suno song' : 'Register track'}</button>
        </div>
      </fieldset>
    </form>
    <p className="card-help small">Public audio URLs stay reachable outside this app. Both upload modes use the same listening payments, voting and refunds.</p>
  </section>
}
