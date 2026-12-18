import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDriveAudioUrl, parseAudioUrl, parseSunoUrl, songLengthProblem, songSource } from '../src/music/sources.js'

const id = '8ef28503-54d3-4d9d-bced-e3c4c3234017'
test('songs must be 15 seconds to 5 minutes, checked before paying', () => {
  assert.equal(songLengthProblem(15), '')
  assert.equal(songLengthProblem(300), '')
  assert.match(songLengthProblem(14.9), /at least 15 seconds/)
  assert.match(songLengthProblem(300.0004), /at most 5 minutes/)
  assert.match(songLengthProblem(Infinity), /no readable length/)
  assert.match(songLengthProblem(NaN), /no readable length/)
})

test('Suno song/embed URLs normalize to one canonical registration and trusted iframe origin', () => {
  const source = parseSunoUrl(`https://www.suno.com/embed/${id.toUpperCase()}/?sh=anything#player`)
  assert.equal(source.url, `https://suno.com/song/${id}`)
  assert.equal(source.embedUrl, `https://suno.com/embed/${id}`)
  assert.equal(source.short, false)
  assert.equal(songSource(source.url).type, 'suno')
})
test('short links require resolution; unrelated pages, lookalike hosts and credentials are rejected', () => {
  assert.equal(parseSunoUrl('https://suno.com/s/ENNq4omguiJ3QSGb?utm=test').short, true)
  for (const url of [`http://suno.com/song/${id}`, `https://suno.com.evil.test/song/${id}`,
    `https://suno.com@evil.test/song/${id}`, `https://name:password@suno.com/song/${id}`,
    `https://suno.com:444/song/${id}`, 'https://suno.com/@someone', 'https://suno.com/playlist/abc']) {
    assert.throws(() => parseSunoUrl(url))
  }
})
test('direct audio URLs keep the native player and Suno pages cannot pass audio URL validation', () => {
  assert.equal(parseAudioUrl(' https://audio.example/song.mp3?version=1 '), 'https://audio.example/song.mp3?version=1')
  assert.equal(songSource('https://audio.example/song.mp3').type, 'audio')
  assert.throws(() => parseAudioUrl(`https://suno.com/song/${id}`), /Upload from Suno/)
  assert.throws(() => parseAudioUrl('http://localhost/file.mp3'))
})

test('Google Drive share and download links resolve to the same public audio source', () => {
  const id = '1DemoPublicAudioFileId_492Example'
  const expected = `https://drive.usercontent.google.com/download?id=${id}&export=download`
  for (const link of [`https://drive.google.com/file/d/${id}/view?usp=sharing`,
    `https://drive.google.com/file/d/${id}/preview`, `https://drive.google.com/open?id=${id}`,
    `https://drive.google.com/uc?export=download&id=${id}`, expected]) {
    assert.equal(parseAudioUrl(link), expected)
  }
  assert.equal(isDriveAudioUrl(expected), true)
  assert.equal(isDriveAudioUrl('https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3'), false)
  assert.equal(isDriveAudioUrl('https://drive.usercontent.google.com.evil.test/download'), false)
  assert.equal(isDriveAudioUrl(''), false)
  assert.equal(parseAudioUrl(`https://drive.google.com/file/d/${id}/view?resourcekey=0-demo-key`), expected + '&resourcekey=0-demo-key')
})

test('Drive folders and malformed file links fail without weakening public HTTPS validation', () => {
  for (const link of ['https://drive.google.com/drive/folders/1234567890',
    'https://drive.google.com/file/d/short/view', 'https://drive.usercontent.google.com/download',
    'https://name:password@drive.google.com/open?id=1234567890', 'http://drive.google.com/open?id=1234567890']) {
    assert.throws(() => parseAudioUrl(link))
  }
})
