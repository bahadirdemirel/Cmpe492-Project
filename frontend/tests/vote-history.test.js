import { test } from 'node:test'
import assert from 'node:assert/strict'
import { voteHistory, voteTotals } from '../src/music/vote-history.js'

const ME = '0x' + 'aa'.repeat(20), OWNER = '0x' + 'bb'.repeat(20), DELEGATE = '0x' + 'dd'.repeat(20), OTHER = '0x' + 'ee'.repeat(20)
const ZERO = '0x' + '00'.repeat(20)
const milli = n => BigInt(n) * 10n ** 15n
let block = 0
const event = (name, args, tx = `0x${++block}`) => ({ name, args, tx, block: ++block, index: 0, at: block * 1000 })

const events = [
  // Round 2: my own vote that played, one that was refunded, and someone else's vote (never shown).
  event('VotesPurchased', { roundId: 2n, songId: 1n, voter: ME, quantity: 2n, amount: milli(2) }),
  event('VotesPurchased', { roundId: 2n, songId: 9n, voter: ME, quantity: 1n, amount: milli(1) }),
  event('VotesPurchased', { roundId: 2n, songId: 1n, voter: OTHER, quantity: 5n, amount: milli(5) }),
  // My delegate placed a vote that I paid for.
  event('VotesPurchased', { roundId: 2n, songId: 1n, voter: ME, quantity: 1n, amount: milli(1) }, '0xbymine'),
  event('DelegatedVotesPurchased', { roundId: 2n, songId: 1n, voter: ME, delegate: DELEGATE, quantity: 1n, amount: milli(1) }, '0xbymine'),
  // I placed votes for OWNER, once directly and once as a batch.
  event('VotesPurchased', { roundId: 2n, songId: 9n, voter: OWNER, quantity: 3n, amount: milli(3) }, '0xforowner'),
  event('DelegatedVotesPurchased', { roundId: 2n, songId: 9n, voter: OWNER, delegate: ME, quantity: 3n, amount: milli(3) }, '0xforowner'),
  event('BatchVotesPurchased', { roundId: 3n, payer: OWNER, delegate: ME, songIds: [4n, 5n], quantities: [1n, 3n], amount: milli(4) }, '0xbatch'),
  // A Golden Vote and an undecided vote for round 3.
  event('GoldenVotePurchased', { roundId: 3n, songId: 6n, voter: ME, uploader: OTHER, amount: milli(10000), creatorShare: milli(1), burned: milli(9999) }),
  event('VotesPurchased', { roundId: 3n, songId: 7n, voter: ME, quantity: 1n, amount: milli(1) }),
  event('RoundFinalized', { roundId: 2n, selected: [1n, 2n, 3n], votedCount: 1n, startMs: 0n, endMs: 0n }),
  event('CreatorPaid', { roundId: 2n, songId: 1n, uploader: OTHER, amount: milli(8) }),
  event('VoteRefunded', { roundId: 2n, songId: 9n, voter: ME, amount: milli(1) }),
  // A local room vote, played but not paid yet.
  event('RoomVotesPurchased', { roomId: 4n, session: 1n, roundId: 2n, songId: 3n, voter: ME, quantity: 2n, amount: milli(20) }),
  event('RoomVotesPurchased', { roomId: 4n, session: 1n, roundId: 2n, songId: 3n, voter: OTHER, quantity: 9n, amount: milli(90) }),
  event('LocalRoundFinalized', { roomId: 4n, session: 1n, roundId: 2n, selected: [3n, 8n] }),
]

test('vote history lists only this account’s votes, newest first, with their results', () => {
  const entries = voteHistory(events, ME.toUpperCase().replace('0X', '0x'))
  assert.equal(entries.length, 9)
  assert.ok(entries.every((entry, i) => i === 0 || entries[i - 1].block >= entry.block))
  const find = (scope, round, song, extra = () => true) => entries.find(e => e.scope === scope && e.round === round && e.songId === song && extra(e))
  assert.deepEqual([find('global', 2, 1, e => !e.placedBy).result, find('global', 2, 1, e => !e.placedBy).settled], ['played', true])
  assert.deepEqual([find('global', 2, 9, e => !e.forOwner).result, find('global', 2, 9, e => !e.forOwner).settled], ['refunded', true])
  assert.equal(find('global', 2, 1, e => e.placedBy).placedBy, DELEGATE)
  assert.equal(find('global', 3, 7).result, 'waiting')
  assert.deepEqual([find('local', 2, 3).result, find('local', 2, 3).settled, find('local', 2, 3).roomId], ['played', false, 4])
  const golden = find('global', 3, 6)
  assert.deepEqual([golden.golden, golden.result, golden.settled, golden.burned], [true, 'golden', true, milli(9999)])
})

test('votes placed for someone else are marked and their refunds follow the owner', () => {
  const entries = voteHistory(events, ME)
  const forOwner = entries.filter(entry => entry.forOwner === OWNER)
  assert.deepEqual(forOwner.map(entry => [entry.round, entry.songId, entry.quantity, entry.amount]).sort(),
    [[2, 9, 3, milli(3)], [3, 4, 1, milli(1)], [3, 5, 3, milli(3)]].sort())
  // Round 2 is fixed without song 9 and OWNER got no refund yet: pending.
  assert.deepEqual([forOwner.find(e => e.round === 2).result, forOwner.find(e => e.round === 2).settled], ['refunded', false])
})

test('totals cover only votes this account paid for', () => {
  const totals = voteTotals(voteHistory(events, ME))
  assert.equal(totals.votes, 2 + 1 + 1 + 1 + 2)
  assert.equal(totals.golden, 1)
  assert.equal(totals.spent, milli(2 + 1 + 1 + 10000 + 1 + 20))
  assert.equal(totals.refunded, milli(1))
  assert.equal(totals.toUploaders, milli(2 + 1 + 1))
  assert.equal(totals.burned, milli(9999))
  assert.equal(totals.pending, milli(1 + 20))
  // Song 1 in round 2 counts once; local song 3 played; global song 9 did not.
  assert.deepEqual([totals.played, totals.decided], [2, 3])
})

test('a batch placed by a delegate is marked on the payer’s own votes', () => {
  const batch = [
    event('VotesPurchased', { roundId: 5n, songId: 2n, voter: ME, quantity: 1n, amount: milli(1) }, '0xb2'),
    event('BatchVotesPurchased', { roundId: 5n, payer: ME, delegate: DELEGATE, songIds: [2n], quantities: [1n], amount: milli(1) }, '0xb2'),
    event('VotesPurchased', { roundId: 5n, songId: 3n, voter: ME, quantity: 1n, amount: milli(1) }, '0xb3'),
    event('BatchVotesPurchased', { roundId: 5n, payer: ME, delegate: ZERO, songIds: [3n], quantities: [1n], amount: milli(1) }, '0xb3'),
  ]
  const entries = voteHistory(batch, ME)
  assert.deepEqual(entries.map(entry => [entry.songId, entry.placedBy]).sort(), [[2, DELEGATE], [3, null]])
})

test('real delegated batch events appear once per song for both the delegate and the payer', () => {
  const tx = '0xrealbatch', events = []
  let logIndex = 0
  const batchEvent = (name, args) => ({ ...event(name, args, tx), block: 100, index: logIndex++ })
  for (const [songId, quantity] of [[4n, 2n], [5n, 3n]]) {
    events.push(batchEvent('VotesPurchased', { roundId: 6n, songId, voter: OWNER, quantity, amount: quantity * milli(1) }))
    events.push(batchEvent('DelegatedVotesPurchased', { roundId: 6n, songId, voter: OWNER, delegate: ME, quantity, amount: quantity * milli(1) }))
  }
  events.push(batchEvent('BatchVotesPurchased', { roundId: 6n, payer: OWNER, delegate: ME,
    songIds: [4n, 5n], quantities: [2n, 3n], amount: milli(5) }))
  events.push(event('RoundFinalized', { roundId: 6n, selected: [4n, 7n, 8n] }))
  events.push(event('CreatorPaid', { roundId: 6n, songId: 4n, uploader: OTHER, amount: milli(2) }))
  events.push(event('VoteRefunded', { roundId: 6n, songId: 5n, voter: OWNER, amount: milli(3) }))
  const delegateEntries = voteHistory(events, ME), payerEntries = voteHistory(events, OWNER)
  assert.equal(delegateEntries.length, 2)
  assert.equal(payerEntries.length, 2)
  assert.equal(new Set(delegateEntries.map(entry => entry.key)).size, 2)
  assert.equal(new Set(payerEntries.map(entry => entry.key)).size, 2)
  assert.ok(delegateEntries.every(entry => entry.forOwner === OWNER && entry.settled))
  assert.ok(payerEntries.every(entry => entry.placedBy === ME && entry.settled))
  assert.equal(delegateEntries.reduce((sum, entry) => sum + entry.quantity, 0), 5)
  assert.deepEqual(delegateEntries.map(entry => [entry.songId, entry.result]).sort(), [[4, 'played'], [5, 'refunded']])
  assert.equal(voteTotals(delegateEntries).spent, 0n)
  assert.deepEqual([voteTotals(payerEntries).spent, voteTotals(payerEntries).refunded, voteTotals(payerEntries).toUploaders],
    [milli(5), milli(3), milli(2)])
})
