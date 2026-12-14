import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apiRequest } from '../src/api/client.js'

test('multipart uploads preserve FormData and let the browser set the boundary', async () => {
  const original = globalThis.fetch
  try {
    let options
    globalThis.fetch = async (_url, value) => { options = value; return new Response(JSON.stringify({ id: 1 }), { status: 201 }) }
    const form = new FormData()
    form.set('file', new Blob(['audio']), 'song.wav')
    await apiRequest('/uploads/', { method: 'POST', body: form, token: 'test-token' })
    assert.equal(options.body, form)
    assert.equal(options.headers['Content-Type'], undefined)
    assert.equal(options.headers.Authorization, 'Token test-token')
  } finally { globalThis.fetch = original }
})

test('JSON confirmations keep token authentication and structured errors', async () => {
  const original = globalThis.fetch
  try {
    let options
    globalThis.fetch = async (_url, value) => { options = value; return new Response(JSON.stringify({ detail: 'wrong wallet' }), { status: 400 }) }
    await assert.rejects(apiRequest('/operations/1/confirm/', { method: 'POST', body: { tx_hash: 'hash' }, token: 'test-token' }),
      error => error.status === 400 && error.message === 'wrong wallet')
    assert.equal(options.headers['Content-Type'], 'application/json')
    assert.deepEqual(JSON.parse(options.body), { tx_hash: 'hash' })
  } finally { globalThis.fetch = original }
})
