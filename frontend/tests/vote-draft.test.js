import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draftQuote, readDraft } from '../src/music/vote-draft.js'
const songs = [4, 5, 6].map(id => ({ onchain_id: id, is_favorite: true }))
const options = { songs, roundId: 2, targetRound: 2, open: true, balance: 10n * 10n ** 18n }
test('draft quotes exact total cost and preserves the chosen tie order', () => {
  assert.deepEqual(draftQuote([{ id: 6, quantity: '2' }, { id: 4, quantity: '3' }], options), {
    ids: [6, 4], quantities: [2, 3], votes: 5, cost: 5n * 10n ** 18n,
  })
})
test('draft refuses stale rounds, repeats, removed favorites, invalid quantities and insufficient budgets', () => {
  const entries = [{ id: 4, quantity: '2' }, { id: 5, quantity: '3' }]
  for (const change of [{ open: false }, { targetRound: 1 }, { blocked: [5] }, { balance: 1n }, { remaining: 4 },
    { songs: [songs[0]] }, { candidates: Array.from({ length: 24 }, (_, i) => i + 10) }]) assert.throws(() => draftQuote(entries, { ...options, ...change }))
  for (const quantity of ['0', '-1', '1.5', '1001', 'NaN', '']) assert.throws(() => draftQuote([{ id: 4, quantity }], options))
  assert.throws(() => draftQuote([entries[0], entries[0]], options))
})
test('stored intent is recoverable while malformed and oversized drafts are discarded', () => {
  const draft = { round: 2, entries: [{ id: 4, quantity: '2' }] }
  assert.deepEqual(readDraft(JSON.stringify(draft)), draft)
  for (const value of ['bad', '{}', JSON.stringify({ ...draft, entries: Array(25).fill(draft.entries[0]) })]) assert.equal(readDraft(value), null)
})
