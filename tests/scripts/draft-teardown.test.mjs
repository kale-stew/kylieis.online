import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deleteAll, teardownTargets } from '../../scripts/lib/draft-teardown.mjs'

const inventory = [
  'kylieis-online', 'kylieis-online-preview', 'photos-api',
  'post-example', 'kio-first-45', 'kio-renamed-45', 'kio-other-145',
].map(id => ({ id }))
const api = async () => inventory

test('PR closure selects every title-derived worker for that PR and no others', async () => {
  const names = await teardownTargets({
    eventName: 'pull_request_target', event: { action: 'closed', pull_request: { number: 45 } },
    github: async endpoint => { assert.equal(endpoint, 'pulls/45'); return { state: 'closed' } }, api,
  })
  assert.deepEqual(names, ['kio-first-45', 'kio-renamed-45'])
})

test('a PR reopened before teardown prevents deletion', async () => {
  await assert.rejects(teardownTargets({
    eventName: 'pull_request_target', event: { action: 'closed', pull_request: { number: 45 } },
    github: async () => ({ state: 'open' }), api,
  }), /no longer closed/)
})

test('branch deletion selects only its shared slug name', async () => {
  assert.deepEqual(await teardownTargets({
    eventName: 'delete', event: { ref_type: 'branch', ref: 'post/example' },
    github: async () => [], api,
  }), ['post-example'])
})

test('a recreated or colliding live branch prevents draft deletion', async () => {
  for (const branch of ['post/example', 'blog/example']) {
    await assert.rejects(teardownTargets({
      eventName: 'delete', event: { ref_type: 'branch', ref: 'post/example' },
      github: async () => [{ name: branch }], api,
    }), /live branch/)
  }
})

test('branch collision checks paginate the complete branch inventory', async () => {
  let page = 0
  await assert.rejects(teardownTargets({
    eventName: 'delete', event: { ref_type: 'branch', ref: 'post/example' }, api,
    github: async () => ++page === 1 ? Array.from({ length: 100 }, (_, i) => ({ name: `fix/fixture-${i}` })) : [{ name: 'blog/example' }],
  }), /live branch/)
  assert.equal(page, 2)
})

test('unsupported events never read account inventory', async () => {
  for (const [eventName, event] of [
    ['pull_request', { action: 'closed', pull_request: { number: 45 } }],
    ['pull_request_target', { action: 'opened', pull_request: { number: 45 } }],
    ['delete', { ref_type: 'tag', ref: 'post/example' }],
    ['delete', { ref_type: 'branch', ref: 'main' }],
  ]) {
    await assert.rejects(teardownTargets({ eventName, event, github: async () => { throw new Error('unexpected GitHub call') }, api: async () => { throw new Error('unexpected Cloudflare call') } }), /unsupported teardown event/)
  }
})

test('network and invalid inventory errors fail closed', async () => {
  const options = { eventName: 'delete', event: { ref_type: 'branch', ref: 'post/example' }, github: async () => [], api }
  await assert.rejects(teardownTargets({ ...options, github: async () => { throw new Error('network failed') } }), /network failed/)
  await assert.rejects(teardownTargets({ ...options, api: async () => ({}) }), /invalid worker inventory/)
})

test('teardown attempts every worker and reports each failure', async () => {
  const attempted = []
  await assert.rejects(deleteAll(['kio-a-45', 'kio-b--45', 'kio-c-45', 'kio-d-45'], async name => {
    attempted.push(name)
    if (name === 'kio-b--45') throw new Error('refused')
    if (name === 'kio-d-45') throw new Error('api down')
  }), error => {
    assert.match(error.message, /teardown failed for 2 worker\(s\)/)
    assert.match(error.message, /kio-b--45: refused/)
    assert.match(error.message, /kio-d-45: api down/)
    return true
  })
  assert.deepEqual(attempted, ['kio-a-45', 'kio-b--45', 'kio-c-45', 'kio-d-45'])
  await deleteAll(['kio-a-45'], async () => {})
})
