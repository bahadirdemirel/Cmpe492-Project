import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Interface, ZeroAddress } from 'ethers'
import { JUKECOIN_ABI } from '../src/web3/config.js'
import { createLedgerReader } from '../src/web3/ledger.js'
import { ledgerRows, ledgerTotals, roomTotals } from '../src/music/ledger.js'

const token = '0x' + '11'.repeat(20), local = '0x' + '22'.repeat(20)
const treasury = '0x' + '33'.repeat(20), owner = '0x' + '44'.repeat(20), unit = 10n ** 18n
const tokenInterface = new Interface(JUKECOIN_ABI)
const localInterface = new Interface(['function treasury() view returns(address)',
  'event RoomCreated(uint256 indexed roomId,address indexed owner,bytes32 indexed requestId,uint256 amount)'])

function fixture(failures = 0) {
  const event = (iface, name, args, address, blockNumber, index) => ({
    ...iface.encodeEventLog(iface.getEvent(name), args), address, blockNumber, index,
    transactionHash: '0x' + blockNumber.toString(16).padStart(64, '0'),
  })
  const logs = [
    event(tokenInterface, 'Transfer', [ZeroAddress, owner, 1000n * unit], token, 1, 0),
    event(tokenInterface, 'FaucetClaimed', [owner, 1000n * unit], token, 1, 1),
    event(tokenInterface, 'Transfer', [owner, treasury, 10n * unit], token, 2, 0),
    event(localInterface, 'RoomCreated', [1, owner, '0x' + '00'.repeat(32), 10n * unit], local, 2, 1),
  ]
  const state = { epoch: 123, block: 100, treasuryCalls: 0, ranges: [], legacy: false }
  const provider = {
    getBlockNumber: async () => state.block,
    getBlock: async number => ({ timestamp: number }),
    call: async tx => {
      if (tx.to.toLowerCase() === local) {
        state.treasuryCalls++
        if (state.treasuryCalls <= failures) throw new Error('Temporary RPC failure')
        return localInterface.encodeFunctionResult('treasury', [treasury])
      }
      const fn = tokenInterface.parseTransaction(tx).name
      if (fn === 'treasury') {
        if (state.legacy) throw new Error('Older contract has no treasury method')
        return tokenInterface.encodeFunctionResult(fn, [treasury])
      }
      return tokenInterface.encodeFunctionResult(fn, [fn === 'epoch' ? state.epoch : fn === 'totalSupply' ? 1000n * unit : 0n])
    },
    getLogs: async range => {
      state.ranges.push(range)
      return logs.filter(log => range.address.includes(log.address) && log.blockNumber >= range.fromBlock && log.blockNumber <= range.toBlock)
    },
  }
  return { state, read: createLedgerReader(provider, token) }
}

test('local discovery recovers after RPC failures and backfills past payments exactly once', async () => {
  const { state, read } = fixture(2)
  for (let attempt = 0; attempt < 2; attempt++) {
    const ledger = await read(local)
    assert.equal(ledger.local, null)
    assert.equal(ledgerTotals(ledgerRows(ledger.events, token)).minted, 1000n * unit)
  }
  // No new block is needed for recovery: the room fee is already in a previously scanned block.
  const recovered = await read(local)
  assert.deepEqual(recovered.local, { address: local, treasury })
  assert.equal(state.treasuryCalls, 3)
  assert.deepEqual(state.ranges.map(range => [range.fromBlock, range.toBlock]), [[0, 100], [0, 100]])
  const rows = ledgerRows(recovered.events, token, recovered.local)
  assert.deepEqual(rows.map(row => row.type), ['faucet', 'room_fee'])
  assert.equal(roomTotals(rows).fees, 10n * unit)
  const refreshed = await read(local)
  assert.deepEqual(refreshed.events, recovered.events)
  assert.equal(state.treasuryCalls, 3)
  assert.equal(state.ranges.length, 2)
})

test('overlapping ledger refreshes share a read, bound log ranges and discard a previous epoch', async () => {
  const { state, read } = fixture()
  state.block = 2500
  const first = read(local), concurrent = read(local)
  assert.equal(first, concurrent)
  const original = await first
  assert.deepEqual(state.ranges.map(range => [range.fromBlock, range.toBlock]), [[0, 1999], [2000, 2500]])
  state.block = 2502
  const next = await read(local)
  assert.deepEqual(state.ranges.at(-1), { address: [token, local], fromBlock: 2501, toBlock: 2502 })
  assert.deepEqual(next.events, original.events)
  state.epoch++
  state.block = 3
  const restarted = await read(local)
  assert.deepEqual(state.ranges.at(-1), { address: [token, local], fromBlock: 0, toBlock: 3 })
  assert.equal(state.treasuryCalls, 2)
  assert.equal(new Set(restarted.events.map(event => `${event.tx}:${event.index}`)).size, restarted.events.length)
  assert.equal(roomTotals(ledgerRows(restarted.events, token, restarted.local)).rooms, 1)
})

test('admin history and balances remain readable on an older contract without treasury metadata', async () => {
  const { state, read } = fixture()
  state.legacy = true
  const ledger = await read()
  assert.equal(ledger.treasury, '')
  assert.equal(ledger.supply, 1000n * unit)
  assert.equal(ledgerTotals(ledgerRows(ledger.events, token)).minted, 1000n * unit)
})
