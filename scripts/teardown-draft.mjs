import fs from 'node:fs'
import { deleteAll, teardownTargets } from './lib/draft-teardown.mjs'
import { workersApi, deleteIsolatedWorker } from './lib/isolated-workers.mjs'

const REPO = 'kale-stew/kylieis.online'

async function github(endpoint) {
  const response = await fetch(`https://api.github.com/repos/${REPO}/${endpoint}`, {
    redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json' },
  })
  if (!response.ok) throw new Error(`GitHub precondition read failed (${response.status})`)
  return response.json()
}

async function main() {
  if (process.env.GITHUB_REPOSITORY !== REPO || !process.env.GH_TOKEN) throw new Error('unexpected teardown repository or missing GitHub token')
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const names = await teardownTargets({ eventName: process.env.GITHUB_EVENT_NAME, event, github, api: workersApi })
  await deleteAll(names, name => deleteIsolatedWorker(name))
  console.log('isolated worker teardown complete')
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
