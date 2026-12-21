import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Interface, ZeroAddress } from 'ethers'
import { JUKECOIN_ABI } from '../src/web3/config.js'
import { LOCAL_ABI } from '../src/web3/local-jukebox.js'
import { receiptActivity, historyDescription, historyTotals, readableAmount, transactionWindow } from '../src/music/transaction-history.js'
const owner = '0x' + '11'.repeat(20), delegate = '0x' + '22'.repeat(20), token = '0x' + '33'.repeat(20)
const local = '0x' + '44'.repeat(20), treasury = '0x' + '55'.repeat(20)
const tokenInterface = new Interface([...JUKECOIN_ABI, 'event Transfer(address indexed from,address indexed to,uint256 value)', 'event Approval(address indexed owner,address indexed spender,uint256 value)'])
const localInterface = new Interface([...LOCAL_ABI, 'event LocalVoteRefunded(uint256 indexed roomId,uint256 indexed session,uint256 indexed roundId,uint256 songId,address voter,uint256 amount)'])
const options = { account: owner, tokenAddress: token, localConfig: { contract_address: local, treasury }, tokenInterface, localInterface }
function event(iface, address, name, args, index) { return { address, index, ...iface.encodeEventLog(iface.getEvent(name), args) } }
function receipt(logs, from = owner) { return { hash: '0x' + 'aa'.repeat(32), from, blockNumber: 10, index: 2, gasUsed: 7n, gasPrice: 3n, logs } }
test('batch and delegated annotations never double-charge real token movements or owner gas', () => {
  const logs = []
  for (const song of [4, 5]) {
    logs.push(event(tokenInterface, token, 'Transfer', [owner, token, 3n], logs.length))
    logs.push(event(tokenInterface, token, 'VotesPurchased', [2, song, owner, 3, 3], logs.length))
    logs.push(event(tokenInterface, token, 'DelegatedVotesPurchased', [2, song, owner, delegate, 3, 3], logs.length))
  }
  logs.push(event(tokenInterface, token, 'BatchVotesPurchased', [2, owner, delegate, [4, 5], [3, 3], 6], logs.length))
  const rows = receiptActivity(receipt(logs, delegate), options)
  assert.equal(rows.length, 2); assert.ok(rows.every(row => row.kind === 'vote' && row.delegate === delegate))
  assert.deepEqual(historyTotals([...rows, ...rows]), { paid: 6n, received: 0n, net: -6n, gas: 0n })
})
test('self listening nets to zero, approvals are not payments, and gas is counted once per transaction', () => {
  const logs = [event(tokenInterface, token, 'Transfer', [owner, owner, 5], 0),
    event(tokenInterface, token, 'ListenPaid', [owner, 1, '0x' + 'bb'.repeat(32), owner, 5], 1),
    event(tokenInterface, token, 'Approval', [owner, local, 100], 2)]
  const rows = receiptActivity(receipt(logs), options)
  assert.deepEqual(historyTotals(rows), { paid: 5n, received: 5n, net: 0n, gas: 21n })
  assert.equal(rows[1].kind, 'approval'); assert.equal(rows[1].paid, 0n)
})
test('local creation and refunds use the actual treasury and preserve session identifiers', () => {
  const logs = [event(tokenInterface, token, 'Transfer', [owner, treasury, 10], 0),
    event(localInterface, local, 'RoomCreated', [1, owner, '0x' + 'cc'.repeat(32), 10], 1),
    event(tokenInterface, token, 'Transfer', [local, owner, 3], 2),
    event(localInterface, local, 'LocalVoteRefunded', [1, 2, 3, 7, owner, 3], 3),
    event(tokenInterface, delegate, 'Transfer', [owner, ZeroAddress, 999], 4)]
  const rows = receiptActivity(receipt(logs), options)
  assert.deepEqual(rows.map(row => row.kind), ['room_fee', 'refund'])
  assert.equal(rows[1].session, 2); assert.equal(rows[1].received, 3n)
})
test('a Golden Vote shows its uploader and platform shares as two classified movements', () => {
  const logs = [event(tokenInterface, token, 'Transfer', [owner, delegate, 1n], 0),
    event(tokenInterface, token, 'Transfer', [owner, treasury, 9n], 1),
    event(tokenInterface, token, 'GoldenVotePurchased', [3, 7, owner, delegate, treasury, 10n, 1n, 9n], 2)]
  const rows = receiptActivity(receipt(logs), options)
  assert.deepEqual(rows.map(row => [row.kind, row.paid, row.round, row.songId]), [['golden', 1n, 3, 7], ['golden_platform', 9n, 3, 7]])
  assert.equal(historyDescription(rows[1], () => 'Gold'), 'Golden Vote · platform share · Gold · round #3')
  const income = receiptActivity(receipt(logs), { ...options, account: delegate })
  assert.deepEqual(income.map(row => [row.kind, row.received]), [['golden', 1n]])
  assert.equal(historyDescription(income[0], () => 'Gold'), 'Golden Vote income · Gold · round #3')
  const platform = receiptActivity(receipt(logs), { ...options, account: treasury })
  assert.deepEqual(platform.map(row => [row.kind, row.received]), [['golden_platform', 9n]])
  assert.equal(historyTotals(rows).paid, 10n)
})
test('registration income follows its actual treasury transfer without double counting metadata', () => {
  const unit = 10n ** 18n
  const logs = [event(tokenInterface, token, 'Transfer', [owner, treasury, 10n * unit], 0),
    event(tokenInterface, token, 'SongRegistered', [7, owner], 1),
    event(tokenInterface, token, 'SongRegistrationPaid', [7, owner, treasury, 10n * unit], 2)]
  const payer = receiptActivity(receipt(logs), options)
  const income = receiptActivity(receipt(logs), { ...options, account: treasury })
  assert.deepEqual(payer.map(row => [row.kind, row.to, row.paid]), [['registration', treasury, 10n * unit]])
  assert.deepEqual(income.map(row => [row.kind, row.from, row.received]), [['registration', owner, 10n * unit]])
})
test('amounts read like money and descriptions name songs with correct plurals', () => {
  const unit = 10n ** 18n
  assert.equal(readableAmount(0n), '0')
  assert.equal(readableAmount(1000n * unit), '1,000')
  assert.equal(readableAmount(unit / 1000n), '0.001')
  assert.equal(readableAmount(469880096985953n), '0.000469')
  assert.equal(readableAmount(5n), '< 0.000001')
  assert.equal(readableAmount(-21n * unit / 1000n), '-0.021')
  const title = id => ({ 7: 'JukeBoxDemo7' })[id]
  assert.equal(historyDescription({ kind: 'vote', paid: 1n, songId: 7, round: 2, quantity: 1 }, title), 'Global votes · JukeBoxDemo7 · round #2 · 1 vote')
  assert.equal(historyDescription({ kind: 'vote', paid: 1n, songId: 9, quantity: 3 }), 'Global votes · Song #9 · 3 votes')
})
test('history pagination never skips transactions sharing a block and deduplicates self-transfer logs', () => {
  const logs = Array.from({ length: 30 }, (_, index) => ({ blockNumber: 100, transactionIndex: index, transactionHash: 'tx' + index, index: 0 }))
  const first = transactionWindow([logs, logs], 100, 0, 42)
  assert.equal(first.selected.length, 25); assert.deepEqual(first.next, { toBlock: 100, beforeTransaction: 5, epoch: 42 })
  const second = transactionWindow([logs, logs], 100, 0, 42, first.next)
  assert.equal(second.selected.length, 5); assert.equal(second.next, null)
  assert.equal(new Set([...first.selected, ...second.selected].map(row => row.transactionHash)).size, 30)
})
