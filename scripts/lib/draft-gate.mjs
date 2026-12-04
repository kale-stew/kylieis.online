import { assertIsolatedWorker } from './draft-name.mjs'

// Wrangler reports version ids as UUIDs; the version hostname uses the first 8 hex chars.
const VERSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// The HTTP probe alone cannot tell a disabled version URL from a wrong hostname:
// both return the same platform not-found page. Require the account setting too.
export function assertPreviewsDisabled(subdomain) {
  if (subdomain?.enabled !== true || subdomain?.previews_enabled !== false) {
    throw new Error(`version URLs not disabled in worker settings (workers.dev ${subdomain?.enabled}, previews ${subdomain?.previews_enabled})`)
  }
}

export function newestVersionId(versions) {
  if (!Array.isArray(versions) || versions.length === 0) throw new Error('no worker versions returned')
  for (const version of versions) {
    if (!VERSION_ID.test(version.id) ||
        !Number.isFinite(Date.parse(version.metadata?.created_on))) {
      throw new Error('invalid worker version metadata')
    }
  }
  return [...versions].sort((a, b) => Date.parse(b.metadata.created_on) - Date.parse(a.metadata.created_on))[0].id
}

// Observed unauthenticated 2026-12-03: 302, this login host/path, and
// WWW-Authenticate: Cloudflare-Access. Do not follow redirects or log JWTs/bodies.
function isAccessLogin(response, hostname) {
  const location = response.headers.get('location')
  if (!location || response.status !== 302) return false
  const url = new URL(location)
  return url.origin === 'https://kylieski.cloudflareaccess.com' &&
    url.pathname === `/cdn-cgi/access/login/${hostname}` &&
    /^Cloudflare-Access(?:\s|$)/i.test(response.headers.get('www-authenticate') || '')
}

export async function verifyDraftGate({ name, versionId, postPath, assetPath, fetchImpl = fetch, timeoutMs = 15_000 }) {
  assertIsolatedWorker(name)
  if (!VERSION_ID.test(versionId)) throw new Error('invalid version id')
  if (!postPath?.startsWith('/writing/') || !assetPath?.startsWith('/styles/')) {
    throw new Error('a built post and static stylesheet are required')
  }
  const hostname = `${name}.kylieski.workers.dev`
  const versionHost = `${versionId.slice(0, 8)}-${hostname}`
  const paths = ['/', postPath, '/api/search?q=a', assetPath]
  for (const host of [hostname, versionHost]) {
    for (const pathname of paths) {
      const url = `https://${host}${pathname}`
      let response
      try {
        response = await fetchImpl(url, {
          redirect: 'manual', credentials: 'omit', cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (error) {
        throw new Error(`request failed: ${url} (${error?.message || error})`, { cause: error })
      }
      try {
        if (response.headers.has('x-kio-origin')) throw new Error(`origin canary exposed: ${url}`)
        if (host === hostname) {
          if (!isAccessLogin(response, hostname)) throw new Error(`Access gate not confirmed: ${url} (${response.status})`)
        } else {
          // The disabled version URL was observed returning Cloudflare's 404
          // "Page not found" / "There is nothing here yet" page. A 200 alone
          // is never proof of safety; require that same platform page signature.
          if (![200, 404].includes(response.status) || response.headers.get('server') !== 'cloudflare') {
            throw new Error(`version URL not confirmed disabled: ${url} (${response.status})`)
          }
          const reader = response.body?.getReader()
          let body = ''
          let bytes = 0
          const decoder = new TextDecoder()
          if (reader) {
            try {
              while (true) {
                const { done, value } = await reader.read()
                if (done) break
                bytes += value.byteLength
                if (bytes > 64 * 1024) throw new Error(`unexpected version response size: ${url}`)
                body += decoder.decode(value, { stream: true })
              }
              body += decoder.decode()
            } finally {
              await reader.cancel()
            }
          }
          if (!body.includes('<title>Page not found</title>') || !body.includes('There is nothing here yet')) {
            throw new Error(`unknown version response: ${url}`)
          }
        }
      } finally {
        if (!response.bodyUsed) await response.body?.cancel()
      }
    }
  }
}
