import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ago, describeActivity, formatClock, labelProjection, mmss, plural, rankCandidates, votingPhase } from '../src/music/rounds.js'

test('formats track lengths as mm:ss and treats missing values as zero', () => {
  assert.equal(mmss(83), '01:23')
  assert.equal(mmss(40.9), '00:40')
  assert.equal(mmss(300), '05:00')
  assert.equal(mmss(undefined), '00:00')
  assert.equal(mmss(-5), '00:00')
})

test('formats countdowns as m:ss and never below zero', () => {
  assert.equal(formatClock(83), '1:23')
  assert.equal(formatClock(4.2), '0:05')
  assert.equal(formatClock(-3), '0:00')
})

test('voting is open until the cutoff, then closed until the next round starts', () => {
  const voting = { id: 2, closesAt: 105_000, startsAt: 120_000 }
  assert.deepEqual(votingPhase(voting, 100_000), { phase: 'open', secondsLeft: 5 })
  assert.deepEqual(votingPhase(voting, 110_000), { phase: 'closed', secondsLeft: 10 })
  assert.equal(votingPhase(null, 0).phase, 'idle')
})

test('ranks candidates by votes and keeps first-vote order for ties, like the contract', () => {
  // The demo scenario: 7 gets two votes; 9, 8 and 10 tie with one vote in that order.
  const ranked = rankCandidates([{ id: 7, votes: 2 }, { id: 9, votes: 1 }, { id: 8, votes: 1 }, { id: 10, votes: 1 }])
  assert.deepEqual(ranked.map(item => item.id), [7, 9, 8, 10])
})

test('labels the projected round: voted places first, then defaults from the line', () => {
  assert.deepEqual(labelProjection([7, 8, 4], 2), [{ id: 7, source: 'voted' }, { id: 8, source: 'voted' }, { id: 4, source: 'default' }])
  assert.deepEqual(labelProjection([4, 5, 6], 0).map(item => item.source), ['default', 'default', 'default'])
})

test('describes activity with names and song titles', () => {
  const name = address => ({ '0xa': 'demo1', '0xb': 'demo2' })[address] || 'someone'
  const title = id => `JukeBoxDemo${id}`
  assert.equal(describeActivity({ kind: 'vote', actor: '0xa', quantity: 2, songId: 7 }, name, title), 'demo1 voted 2× for JukeBoxDemo7')
  assert.equal(describeActivity({ kind: 'delegated', actor: '0xa', delegate: '0xb', quantity: 1, songId: 3 }, name, title),
    'demo2 voted 1× for JukeBoxDemo3 on behalf of demo1')
  assert.equal(describeActivity({ kind: 'round', roundId: 2, selected: [7, 9, 8] }, name, title),
    'Round #2 is fixed: JukeBoxDemo7, JukeBoxDemo9, JukeBoxDemo8')
  assert.equal(describeActivity({ kind: 'refund', actor: '0xb', songId: 10, roundId: 2 }, name, title), 'demo2 got a refund for JukeBoxDemo10 (round #2)')
  assert.equal(plural(1, 'vote'), '1 vote')
  assert.equal(plural(0, 'vote'), '0 votes')
  assert.equal(describeActivity({ kind: 'start', roundId: 1, selected: [1, 2, 3] }, name, title),
    'The broadcast started: round #1 plays JukeBoxDemo1, JukeBoxDemo2, JukeBoxDemo3')
})

test('shows short relative times', () => {
  assert.equal(ago(1_000, 6_000), '5 s ago')
  assert.equal(ago(0, 125_000), '2 min ago')
})
