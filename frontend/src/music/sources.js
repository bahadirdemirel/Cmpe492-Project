const clipIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const sunoHosts = new Set(['suno.com', 'www.suno.com'])
const driveFileIdPattern = /^[a-zA-Z0-9_-]{10,200}$/

export function isDriveAudioUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'drive.usercontent.google.com' && url.pathname === '/download'
      && !url.username && !url.password && !url.port && driveFileIdPattern.test(url.searchParams.get('id') || '')
  } catch { /* No audio source yet. */ }
  return false
}

export function parseSunoUrl(value) {
  let url
  try { url = new URL(value.trim()) } catch { throw new Error('Enter a complete Suno HTTPS song or share link.') }
  if (url.protocol !== 'https:' || !sunoHosts.has(url.hostname.toLowerCase()) || url.username || url.password || url.port) {
    throw new Error('Use a link on https://suno.com. Other hosts and embedded credentials are not accepted.')
  }
  const parts = url.pathname.replace(/\/$/, '').split('/').filter(Boolean)
  if (parts.length === 2 && ['song', 'embed'].includes(parts[0]) && clipIdPattern.test(parts[1])) {
    const id = parts[1].toLowerCase()
    return { type: 'suno', id, url: `https://suno.com/song/${id}`, embedUrl: `https://suno.com/embed/${id}`, short: false }
  }
  if (parts.length === 2 && parts[0] === 's' && /^[a-zA-Z0-9]{8,32}$/.test(parts[1])) {
    return { type: 'suno', url: `https://suno.com/s/${parts[1]}`, short: true }
  }
  throw new Error('Use one Suno song link. Profiles, playlists and other Suno pages are not supported.')
}

export function parseAudioUrl(value) {
  let url
  try { url = new URL(value.trim()) } catch { throw new Error('Enter a public HTTPS audio-file URL.') }
  if (url.protocol !== 'https:' || url.username || url.password || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Use a public HTTPS audio-file URL without credentials.')
  }
  if (sunoHosts.has(url.hostname.toLowerCase())) throw new Error('Use this page in Upload from Suno; this field needs a direct playable audio URL.')
  if (['drive.google.com', 'drive.usercontent.google.com'].includes(url.hostname)) {
    const pathId = url.pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)(?:\/(?:view|preview))?\/?$/)?.[1]
    const queryId = ['/uc', '/open', '/download'].includes(url.pathname) ? url.searchParams.get('id') : null
    const id = pathId || queryId
    if (url.port || !driveFileIdPattern.test(id || '')) throw new Error('Use a Google Drive share link to one public audio file, not a folder or Drive homepage.')
    const audio = new URL('https://drive.usercontent.google.com/download')
    audio.searchParams.set('id', id)
    audio.searchParams.set('export', 'download')
    const resourceKey = url.searchParams.get('resourcekey')
    if (resourceKey) {
      if (resourceKey.length > 256) throw new Error('The Google Drive resource key is invalid.')
      audio.searchParams.set('resourcekey', resourceKey)
    }
    return audio.href
  }
  return url.href
}

export function songSource(url) {
  try {
    const source = parseSunoUrl(url)
    if (!source.short) return source
  } catch { /* A direct audio source uses the native player. */ }
  return { type: 'audio', url }
}
