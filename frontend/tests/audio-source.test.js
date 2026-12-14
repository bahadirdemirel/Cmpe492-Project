import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playableAudioUrl } from '../src/music/audio-source.js'

test('Drive playback uses the public audio relay while ordinary hosts retain direct playback', () => {
  const id = '1DemoPublicAudioFileId_492Example'
  assert.equal(playableAudioUrl(`https://drive.usercontent.google.com/download?id=${id}&export=download`, 'https://api.example/api/'),
    `https://api.example/api/sources/drive/audio/?id=${id}`)
  assert.equal(playableAudioUrl(`https://drive.usercontent.google.com/download?id=${id}&resourcekey=0-demo`, 'https://api.example/api'),
    `https://api.example/api/sources/drive/audio/?id=${id}&resourcekey=0-demo`)
  for (const url of ['https://audio.example/song.mp3', 'https://drive.usercontent.google.com.evil.test/download?id=' + id]) {
    assert.equal(playableAudioUrl(url), url)
  }
})
