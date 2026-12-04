import { describe, expect, it, vi } from 'vitest'
import { assertPreviewsDisabled, newestVersionId, verifyDraftGate } from '../../scripts/lib/draft-gate.mjs'

const name = 'post-gate-test'
const hostname = `${name}.kylieski.workers.dev`
const versionId = '6421c31e-0000-4000-8000-000000000000'
const options = { name, versionId, postPath: '/writing/test-post', assetPath: '/styles/globals.css' }
const platformHtml = '<title>Page not found</title><h1>There is nothing here yet</h1>'

function challenge() {
  return new Response(null, { status: 302, headers: {
    location: `https://kylieski.cloudflareaccess.com/cdn-cgi/access/login/${hostname}?redirect_url=%2F`,
    'www-authenticate': `Cloudflare-Access resource_metadata="https://${hostname}/.well-known/cloudflare-access-protected-resource/"`,
  } })
}

function disabled(status = 404) {
  return new Response(platformHtml, { status, headers: { server: 'cloudflare' } })
}

function safeFetch() {
  return vi.fn<typeof fetch>(async input => String(input).startsWith(`https://${hostname}/`) ? challenge() : disabled())
}

describe('draft gate', () => {
  it('checks all four paths on both hostnames without credentials or following redirects', async () => {
    const fetchImpl = safeFetch()
    await verifyDraftGate({ ...options, fetchImpl })
    expect(fetchImpl).toHaveBeenCalledTimes(8)
    const paths = ['/', '/writing/test-post', '/api/search?q=a', '/styles/globals.css']
    expect(fetchImpl.mock.calls.map(([url]) => String(url))).toEqual(
      [hostname, `6421c31e-${hostname}`].flatMap(host => paths.map(path => `https://${host}${path}`)),
    )
    for (const [, init] of fetchImpl.mock.calls) {
      expect(init).toMatchObject({ credentials: 'omit', redirect: 'manual', cache: 'no-store' })
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      expect(init?.headers).toBeUndefined()
    }
  })

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('rejects an origin canary on response %s, regardless of status', async index => {
    const fetchImpl = safeFetch()
    for (let i = 0; i < index; i++) fetchImpl.mockResolvedValueOnce(i < 4 ? challenge() : disabled())
    const exposed = index < 4 ? challenge() : disabled()
    exposed.headers.set('x-kio-origin', '1')
    fetchImpl.mockResolvedValueOnce(exposed)
    await expect(verifyDraftGate({ ...options, fetchImpl })).rejects.toThrow('origin canary exposed')
  })

  it.each([200, 403, 404, 500])('does not mistake HTTP %s for Access', async status => {
    const fetchImpl = safeFetch().mockResolvedValueOnce(new Response('not a gate', { status }))
    await expect(verifyDraftGate({ ...options, fetchImpl })).rejects.toThrow('Access gate not confirmed')
  })

  it('rejects a redirect to an unrelated login host', async () => {
    const response = challenge()
    response.headers.set('location', `https://evil.example/cdn-cgi/access/login/${hostname}`)
    await expect(verifyDraftGate({ ...options, fetchImpl: safeFetch().mockResolvedValueOnce(response) })).rejects.toThrow('Access gate not confirmed')
  })

  it('requires the observed Access authentication header too', async () => {
    const response = challenge()
    response.headers.delete('www-authenticate')
    await expect(verifyDraftGate({ ...options, fetchImpl: safeFetch().mockResolvedValueOnce(response) })).rejects.toThrow('Access gate not confirmed')
  })

  it.each([200, 404])('accepts the known disabled platform page with HTTP %s', async status => {
    const fetchImpl = vi.fn<typeof fetch>(async input => String(input).startsWith(`https://${hostname}/`) ? challenge() : disabled(status))
    await expect(verifyDraftGate({ ...options, fetchImpl })).resolves.toBeUndefined()
  })

  it.each([200, 404, 500])('rejects arbitrary version HTML with HTTP %s even without a canary', async status => {
    const fetchImpl = vi.fn<typeof fetch>(async input => String(input).startsWith(`https://${hostname}/`) ? challenge() : new Response('site content', { status, headers: { server: 'cloudflare' } }))
    await expect(verifyDraftGate({ ...options, fetchImpl })).rejects.toThrow()
  })

  it.each([0, 4])('fails closed on a network error at response %s', async index => {
    const fetchImpl = safeFetch()
    for (let i = 0; i < index; i++) fetchImpl.mockResolvedValueOnce(challenge())
    fetchImpl.mockRejectedValueOnce(new TypeError('network failed'))
    await expect(verifyDraftGate({ ...options, fetchImpl })).rejects.toThrow(/^request failed: https:\/\/\S+ \(network failed\)$/)
  })

  it('passes the configured timeout and names the URL that timed out', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const fetchImpl = safeFetch().mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'))
    await expect(verifyDraftGate({ ...options, fetchImpl, timeoutMs: 30_000 })).rejects.toThrow(`request failed: https://${hostname}/ (The operation timed out.)`)
    expect(timeout).toHaveBeenCalledWith(30_000)
    timeout.mockRestore()
  })

  it('rejects oversized version response bodies', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async input => String(input).startsWith(`https://${hostname}/`) ? challenge() : new Response(platformHtml + 'a'.repeat(65 * 1024), { status: 404, headers: { server: 'cloudflare' } }))
    await expect(verifyDraftGate({ ...options, fetchImpl })).rejects.toThrow('unexpected version response size')
  })

  it('rejects non-isolated workers before making requests', async () => {
    const fetchImpl = safeFetch()
    await expect(verifyDraftGate({ ...options, name: 'kylieis-online', fetchImpl })).rejects.toThrow()
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('newest version', () => {
  it('sorts by timestamp, not the ascending order returned by Wrangler', () => {
    const older = { id: '11111111-0000-4000-8000-000000000000', metadata: { created_on: '2026-12-01T00:00:00Z' } }
    const newer = { id: versionId, metadata: { created_on: '2026-12-03T00:00:00Z' } }
    expect(newestVersionId([older, newer])).toBe(versionId)
    expect(newestVersionId([newer, older])).toBe(versionId)
  })

  it.each([[], {}, [{ id: 'not-a-version', metadata: { created_on: '2026-12-03' } }], [{ id: versionId, metadata: {} }]])('refuses invalid version output', versions => {
    expect(() => newestVersionId(versions)).toThrow()
  })
})

describe('worker preview settings', () => {
  it('accepts workers.dev on with version URLs off', () => {
    expect(() => assertPreviewsDisabled({ enabled: true, previews_enabled: false })).not.toThrow()
  })

  it.each([
    { enabled: true, previews_enabled: true },
    { enabled: true },
    { enabled: false, previews_enabled: false },
    { enabled: 'true', previews_enabled: 'false' },
    {},
    null,
    undefined,
  ])('refuses %j', subdomain => {
    expect(() => assertPreviewsDisabled(subdomain)).toThrow('version URLs not disabled')
  })
})
