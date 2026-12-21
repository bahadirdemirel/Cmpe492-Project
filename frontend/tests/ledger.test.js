import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ESCROW, MINT, ledgerRows, ledgerTotals, roomTotals, roundDetail, roundResults, songTotals, uploaderTotals } from '../src/music/ledger.js'

const A = '0x' + 'aa'.repeat(20), B = '0x' + 'bb'.repeat(20), D = '0x' + 'dd'.repeat(20)
const treasury = '0x' + '77'.repeat(20)
const juke = n => BigInt(n) * 10n ** 18n
let index = 0
const event = (name, args, tx = `0x${++index}`, at = 0) => ({ name, args, tx, block: index, index, at })

const events = [
  event('FaucetClaimed', { account: A.toUpperCase(), amount: juke(1000) }),
  event('SongRegistered', { songId: 1n, uploader: B }, '0xsuno'),
  event('SongRegistrationPaid', { songId: 1n, uploader: B, treasury, amount: juke(10) }, '0xsuno'),
  event('SunoSongRegistered', { songId: 1n, uploader: B, sourceUrl: 'https://suno.com/song/x' }, '0xsuno'),
  event('RoundFinalized', { roundId: 1n, selected: [1n, 2n, 3n], votedCount: 0n, startMs: 1000n, endMs: 5000n }),
  event('VotesPurchased', { roundId: 2n, songId: 1n, voter: A, quantity: 2n, amount: juke(2) }, '0xvote', 1500),
  event('VotesPurchased', { roundId: 2n, songId: 1n, voter: A, quantity: 1n, amount: juke(1) }, '0xdelegated', 1600),
  event('DelegatedVotesPurchased', { roundId: 2n, songId: 1n, voter: A, delegate: D, quantity: 1n, amount: juke(1) }, '0xdelegated', 1600),
  event('ListenPaid', { listener: A, songId: 1n, listenId: '0x00', uploader: B, amount: juke(1) }, '0xlisten', 2000),
  event('ListenPaid', { listener: A, songId: 2n, listenId: '0x01', uploader: D, amount: juke(1) }, '0xlate', 9000),
  event('RoundFinalized', { roundId: 2n, selected: [1n, 4n, 5n], votedCount: 1n, startMs: 5000n, endMs: 9000n }),
  event('CreatorPaid', { roundId: 2n, songId: 1n, uploader: B, amount: juke(3) }),
  event('VoteRefunded', { roundId: 2n, songId: 1n, voter: A, amount: juke(1) }),
]

test('ledger rows show who gives and who receives JUKE', () => {
  const rows = ledgerRows(events)
  const byType = type => rows.filter(row => row.type === type)
  assert.deepEqual([byType('faucet')[0].from, byType('faucet')[0].to], [MINT, A])
  assert.deepEqual([byType('upload')[0].from, byType('upload')[0].to, byType('upload')[0].suno], [B, treasury, true])
  assert.deepEqual([byType('listen')[0].from, byType('listen')[0].to], [A, B])
  assert.deepEqual([byType('payout')[0].from, byType('refund')[0].to], [ESCROW, A])
})

test('ordinary transfers remain visible and delegated vote transfers count only once', () => {
  const escrow = '0x' + 'ee'.repeat(20)
  const rows = ledgerRows([
    { name: 'Transfer', args: { from: A, to: escrow, value: juke(2) }, tx: 'vote', block: 1, index: 0, at: 1 },
    { name: 'VotesPurchased', args: { roundId: 2n, songId: 1n, voter: A, quantity: 2n, amount: juke(2) }, tx: 'vote', block: 1, index: 1, at: 1 },
    { name: 'DelegatedVotesPurchased', args: { roundId: 2n, songId: 1n, voter: A, delegate: D, quantity: 2n, amount: juke(2) }, tx: 'vote', block: 1, index: 2, at: 1 },
    { name: 'Transfer', args: { from: A, to: B, value: juke(5) }, tx: 'gift', block: 2, index: 0, at: 2 },
  ], escrow)
  assert.deepEqual(rows.map(row => row.type), ['delegated', 'transfer'])
  assert.equal(rows[1].amount, juke(5))
  assert.equal(ledgerTotals(rows).votes, 2)
})

test('local room payments get their own types, absorb their transfers and stay out of global numbers', () => {
  const local = { address: '0x' + '44'.repeat(20), treasury: '0x' + '55'.repeat(20) }
  const tx = (name, args, id, logIndex) => ({ name, args, tx: id, block: logIndex, index: logIndex, at: logIndex })
  const rows = ledgerRows([
    tx('Transfer', { from: A, to: local.treasury, value: juke(10_000) }, 'create', 0),
    tx('RoomCreated', { roomId: 1n, owner: A, requestId: '0x00', amount: juke(10_000) }, 'create', 1),
    tx('Transfer', { from: B, to: local.address, value: juke(3) }, 'vote', 2),
    tx('RoomVotesPurchased', { roomId: 1n, session: 1n, roundId: 2n, songId: 5n, voter: B, quantity: 3n, amount: juke(3) }, 'vote', 3),
    tx('Transfer', { from: local.address, to: D, value: juke(3) }, 'pay', 4),
    tx('LocalCreatorPaid', { roomId: 1n, session: 1n, roundId: 2n, songId: 5n, uploader: D, amount: juke(3) }, 'pay', 5),
  ], '', local)
  assert.deepEqual(rows.map(row => row.type), ['room_fee', 'room_vote', 'room_payout'])
  assert.deepEqual([rows[0].from, rows[0].to, rows[1].to, rows[2].from], [A, local.treasury, local.address, local.address])
  assert.deepEqual([rows[1].roomId, rows[1].localRound, rows[1].roundId], [1, 2, undefined])
  assert.deepEqual(roomTotals(rows), { rooms: 1, fees: juke(10_000), votes: 3, voteAmount: juke(3), paidOut: juke(3), refunded: 0n })
  assert.deepEqual([ledgerTotals(rows).votes, ledgerTotals(rows).paidOut, roundResults(rows, null).length], [0, 0n, 0])
  // Without the local jukebox's address the same transfers stay visible as plain token transfers.
  assert.deepEqual(ledgerRows([tx('Transfer', { from: A, to: local.treasury, value: 1n }, 'x', 0),
    tx('RoomCreated', { roomId: 1n, owner: A, requestId: '0x00', amount: 1n }, 'x', 1)]).map(row => row.type), ['transfer'])
})

test('a Golden Vote is one row that absorbs its uploader share and its platform share', () => {
  const tx = (name, args, logIndex) => ({ name, args, tx: 'gold', block: 3, index: logIndex, at: 3 })
  const rows = ledgerRows([
    tx('Transfer', { from: A, to: B, value: juke(1) }, 0),
    tx('Transfer', { from: A, to: treasury, value: juke(9) }, 1),
    tx('GoldenVotePurchased', { roundId: 4n, songId: 2n, voter: A, uploader: B, treasury, amount: juke(10), creatorShare: juke(1), platformShare: juke(9) }, 2),
    event('RoundFinalized', { roundId: 4n, selected: [2n, 5n, 6n], votedCount: 1n, startMs: 1000n, endMs: 4000n }),
  ])
  assert.deepEqual(rows.map(row => row.type), ['golden', 'round'])
  assert.deepEqual([rows[0].from, rows[0].to, rows[0].amount, rows[0].roundId, rows[0].songId], [A, B, juke(10), 4, 2])
  const totals = ledgerTotals(rows)
  assert.deepEqual([totals.golden, totals.platformIncome, totals.votes], [1, juke(9), 0])
  assert.deepEqual(uploaderTotals(rows).map(owner => [owner.address, owner.earned]), [[B, juke(1)]])
  assert.deepEqual(roundResults(rows, null)[0].golden, { songId: 2, voter: A })
  const detail = roundDetail(rows, 4, null)
  assert.deepEqual([detail.golden.voter, detail.golden.platformShare, detail.lineup.map(song => song.golden)], [A, juke(9), [true, false, false]])
})

test('one self-listen transfer is represented once and does not hide a separate equal transfer', () => {
  const rows = ledgerRows([
    { name: 'Transfer', args: { from: A, to: A, value: juke(1) }, tx: 'self', block: 1, index: 0, at: 1 },
    { name: 'ListenPaid', args: { listener: A, uploader: A, songId: 1n, amount: juke(1) }, tx: 'self', block: 1, index: 1, at: 1 },
    { name: 'Transfer', args: { from: A, to: A, value: juke(1) }, tx: 'gift', block: 2, index: 0, at: 2 },
  ])
  assert.deepEqual(rows.map(row => row.type), ['listen', 'transfer'])
  assert.equal(ledgerTotals(rows).listens, 1)
})

test('a delegated vote is one row, paid by the owner and placed by the delegate', () => {
  const rows = ledgerRows(events)
  assert.equal(rows.filter(row => row.type === 'vote').length, 1)
  const [delegated] = rows.filter(row => row.type === 'delegated')
  assert.deepEqual([delegated.from, delegated.to, delegated.by, delegated.quantity], [A, ESCROW, D, 1])
})

test('totals, round results and rankings add up', () => {
  const rows = ledgerRows(events)
  const totals = ledgerTotals(rows)
  assert.deepEqual([totals.claims, totals.uploads, totals.listens, totals.votes, totals.rounds], [1, 1, 2, 3, 2])
  assert.deepEqual([totals.platformIncome, totals.paidOut, totals.refunded], [juke(10), juke(3), juke(1)])

  const [second, first] = roundResults(rows, 3)
  assert.deepEqual([second.id, second.votes, second.voters, second.listens, second.paymentsDone], [2, 3, 1, 0, true])
  assert.deepEqual([first.id, first.listens], [1, 1])
  assert.equal(roundResults(rows, 2)[0].paymentsDone, false)
  assert.equal(roundResults(rows, null)[0].paymentsDone, true)

  assert.deepEqual(songTotals(rows).map(song => [song.id, song.votes, song.listens]), [[1, 3, 1], [2, 0, 1]])
  assert.deepEqual(uploaderTotals(rows).map(owner => [owner.address, owner.earned]), [[B, juke(4)], [D, juke(1)]])
  assert.deepEqual(second.songVotes, { 1: 3 })
})

test('round detail ranks votes like the contract and explains a lost tie', () => {
  const vote = (song, voter, quantity, at) => event('VotesPurchased', { roundId: 7n, songId: BigInt(song), voter, quantity: BigInt(quantity), amount: juke(quantity) }, undefined, at)
  const rows = ledgerRows([
    vote(1, A, 2, 100), vote(3, B, 1, 110), vote(2, D, 2, 120), vote(4, A, 1, 130),
    event('RoundFinalized', { roundId: 7n, selected: [1n, 2n, 3n], votedCount: 3n, startMs: 1000n, endMs: 4000n }),
    event('ListenPaid', { listener: B, songId: 2n, listenId: '0x02', uploader: D, amount: juke(1) }, undefined, 1500),
    event('ListenPaid', { listener: B, songId: 2n, listenId: '0x03', uploader: D, amount: juke(1) }, undefined, 900),
    event('CreatorPaid', { roundId: 7n, songId: 1n, uploader: B, amount: juke(2) }),
    event('VoteRefunded', { roundId: 7n, songId: 4n, voter: A, amount: juke(1) }),
  ])
  const detail = roundDetail(rows, 7, 8)
  assert.deepEqual(detail.ranking.map(song => [song.id, song.votes, song.played]), [[1, 2, true], [2, 2, true], [3, 1, true], [4, 1, false]])
  assert.deepEqual(detail.ranking[3].tieLostTo, [3])
  assert.deepEqual(detail.ranking[0].tieLostTo, [])
  assert.deepEqual(detail.lineup.map(song => [song.id, song.voted, song.votes]), [[1, true, 2], [2, true, 2], [3, true, 1]])
  assert.deepEqual(detail.votes.map(row => row.outcome), ['paid', 'paid', 'paid', 'refund'])
  const voterA = detail.voters.find(voter => voter.address === A)
  assert.deepEqual([voterA.votes, voterA.spent, voterA.toCreators, voterA.refunded, voterA.songs], [3, juke(3), juke(2), juke(1), 2])
  assert.deepEqual([detail.listens.length, detail.totals.votes, detail.totals.refunded, detail.paymentsDone], [1, 6, juke(1), true])
  assert.equal(roundDetail(rows, 7, 7).paymentsDone, false)
  assert.equal(roundDetail(rows, 99, null), null)
})
