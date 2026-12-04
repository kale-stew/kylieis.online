import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deleteIsolatedWorker, workersApi } from '../../scripts/lib/isolated-workers.mjs'

test('cleanup re-reads, uses force=false, then verifies absence', async () => {
  const calls = []
  const api = async (...args) => { calls.push(args); return [] }
  await deleteIsolatedWorker('post-gate-test', { api })
  assert.deepEqual(calls, [
    ['scripts/post-gate-test/settings'],
    ['scripts/post-gate-test?force=false', { method: 'DELETE' }],
    ['scripts'],
  ])
})

test('cleanup refuses shared and production workers before any API call', async () => {
  let called = false
  for (const name of ['kylieis-online', 'kylieis-online-preview', 'photos-api']) {
    await assert.rejects(deleteIsolatedWorker(name, { api: async () => { called = true } }))
  }
  assert.equal(called, false)
})

test('cleanup stops if its precondition read fails', async () => {
  let count = 0
  await assert.rejects(deleteIsolatedWorker('post-gate-test', { api: async () => {
    count++
    throw new Error('network error')
  } }), /network error/)
  assert.equal(count, 1)
})

test('cleanup reports a worker that remains in the account', async () => {
  await assert.rejects(deleteIsolatedWorker('post-gate-test', {
    api: async () => [{ id: 'post-gate-test' }],
  }), /could not verify deletion/)
})

test('API client rejects HTTP and API failures, and does not print error payloads', async t => {
  const original = process.env.CLOUDFLARE_API_TOKEN
  process.env.CLOUDFLARE_API_TOKEN = 'dummy-test-value'
  t.after(() => {
    if (original === undefined) delete process.env.CLOUDFLARE_API_TOKEN
    else process.env.CLOUDFLARE_API_TOKEN = original
  })
  const fetchImpl = async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer dummy-test-value')
    assert.equal(init.redirect, 'error')
    return Response.json({ success: false, errors: [{ code: 10000, message: 'do not log this payload' }] }, { status: 403 })
  }
  await assert.rejects(workersApi('scripts', { fetchImpl }), error => {
    assert.match(error.message, /403/)
    assert.match(error.message, /10000/)
    assert.doesNotMatch(error.message, /dummy-test-value|do not log/)
    return true
  })
  await assert.rejects(workersApi('scripts', {
    fetchImpl: async () => Response.json({ success: false, errors: [] }),
  }))
  await assert.doesNotReject(workersApi('scripts/post-gate-test?force=false', {
    method: 'DELETE', fetchImpl: async () => new Response(null, { status: 204 }),
  }))
  await assert.rejects(workersApi('scripts', {
    fetchImpl: async () => new Response('private-looking invalid payload', { status: 502 }),
  }), error => {
    assert.match(error.message, /invalid JSON/)
    assert.doesNotMatch(error.message, /private-looking/)
    return true
  })
})
