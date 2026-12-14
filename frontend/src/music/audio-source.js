import { API_URL } from '../api/client.js'
import { isDriveAudioUrl } from './sources.js'

const defaultApi = (import.meta.env?.DEV && import.meta.env?.VITE_DEV_DRIVE_AUDIO_API_URL) || API_URL

export function playableAudioUrl(value, apiBase = defaultApi) {
  if (!isDriveAudioUrl(value)) return value
  const original = new URL(value)
  const proxy = new URL(apiBase.replace(/\/+$/, '') + '/sources/drive/audio/')
  proxy.searchParams.set('id', original.searchParams.get('id'))
  const resourceKey = original.searchParams.get('resourcekey')
  if (resourceKey) proxy.searchParams.set('resourcekey', resourceKey)
  return proxy.href
}
