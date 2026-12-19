import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ownedSongIds } from '../src/music/ownership.js'

const linked = '0x' + 'ab'.repeat(20), selected = '0x' + 'cd'.repeat(20)
const songs = [{ id: 1, uploader_address: linked }, { id: 2, uploader_address: selected }, { id: 3, uploader_address: linked.toUpperCase() }]
test('your music includes only the linked wallet even when MetaMask selects another uploader', () => {
  assert.deepEqual(ownedSongIds(songs, linked), [1, 3])
  assert.deepEqual(ownedSongIds(songs, selected), [2])
})
test('an unlinked profile does not inherit the selected wallet’s music', () => {
  assert.deepEqual(ownedSongIds(songs, null), [])
  assert.deepEqual(ownedSongIds(songs, ''), [])
})
