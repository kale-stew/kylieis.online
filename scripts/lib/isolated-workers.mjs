import { assertIsolatedWorker } from './draft-name.mjs'

const ACCOUNT = 'bb52c0e5f3a93fc72779915d7dc6982b'

export async function workersApi(endpoint, { method = 'GET', fetchImpl = fetch } = {}) {
  const token = process.env.CLOUDFLARE_API_TOKEN
  if (!token) throw new Error('CLOUDFLARE_API_TOKEN is required for isolated worker cleanup')
  const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/workers/${endpoint}`, {
    method, redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { Authorization: `Bearer ${token}` },
  })
  const body = await response.text()
  // The delete endpoint also permits an empty successful response.
  if (method === 'DELETE' && response.ok && !body.trim()) return
  let data
  try {
    data = JSON.parse(body)
  } catch {
    throw new Error(`worker ${method} returned invalid JSON (${response.status})`)
  }
  if (!response.ok || data?.success !== true) {
    // Never print the token, full API response, or draft content.
    throw new Error(`worker ${method} failed (${response.status}); API codes: ${(data?.errors || []).map(e => e.code).join(',')}`)
  }
  return data.result
}

export async function deleteIsolatedWorker(name, { api = workersApi } = {}) {
  assertIsolatedWorker(name)
  // Re-read immediately before deletion; never force deletion of dependencies.
  await api(`scripts/${name}/settings`)
  await api(`scripts/${name}?force=false`, { method: 'DELETE' })
  const remaining = await api('scripts')
  if (!Array.isArray(remaining) || remaining.some(worker => worker.id === name)) {
    throw new Error(`could not verify deletion of ${name}`)
  }
  console.log(`deleted isolated worker: ${name}`)
}
