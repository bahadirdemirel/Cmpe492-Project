import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rankOwners, rankSongs } from '../src/music/charts.js'

const entry = (id, votes, listens, registeredAt, owner = '0xAB', delegated = 0) => ({
  id, votes, delegated, listens, registeredAt, song: { uploader_address: owner },
})

test('charts keep votes primary, break ties by engagement and recency, and exclude inactive songs', () => {
  const entries = [entry(1, 4, 50, 100), entry(2, 5, 1, 100), entry(3, 5, 2, 100), entry(4, 5, 2, 200), entry(5, 0, 0, 300), entry(6, 0, 1, 100)]
  assert.deepEqual(rankSongs(entries).map(item => item.id), [4, 3, 2, 1, 6])
  assert.equal(entries[0].id, 1)
})

test('delegated votes count once and owner charts aggregate wallets case-insensitively', () => {
  const entries = [entry(1, 5, 1, 100, '0xAB', 3), entry(2, 2, 2, 200, '0xab', 2), entry(3, 6, 100, 300, '0xCD', 6)]
  const owners = rankOwners(entries)
  assert.equal(owners[0].address, '0xab')
  assert.equal(owners[0].votes, 7)
  assert.equal(owners[0].delegated, 5)
  assert.equal(owners[0].tracks, 2)
  assert.equal(owners[0].listens, 3)
  assert.equal(owners[0].registeredAt, 200)
  assert.deepEqual(rankSongs(entries).map(item => item.id), [3, 1, 2])
})
