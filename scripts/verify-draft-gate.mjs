import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { assertIsolatedWorker } from './lib/draft-name.mjs'
import { assertPreviewsDisabled, newestVersionId, verifyDraftGate } from './lib/draft-gate.mjs'
import { deleteIsolatedWorker, workersApi } from './lib/isolated-workers.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const [name, ...flags] = process.argv.slice(2)

async function main() {
  assertIsolatedWorker(name)
  if (flags.some(flag => flag !== '--delete-on-failure')) throw new Error('unknown gate checker option')
  try {
    assertPreviewsDisabled(await workersApi(`scripts/${name}/subdomain`))
    const versions = JSON.parse(execFileSync(process.execPath, [
      path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js'),
      'versions', 'list', '--name', name, '--json',
    ], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }))
    const writing = path.join(ROOT, 'static/writing')
    const post = fs.readdirSync(writing).sort().find(entry => fs.existsSync(path.join(writing, entry, 'index.html')))
    if (!post || !fs.existsSync(path.join(ROOT, 'static/styles/globals.css'))) {
      throw new Error('gate test requires a built post and styles/globals.css')
    }
    await verifyDraftGate({
      name, versionId: newestVersionId(versions),
      postPath: `/writing/${encodeURIComponent(post)}`, assetPath: '/styles/globals.css',
    })
    console.log(`draft gate passed: https://${name}.kylieski.workers.dev`)
  } catch (error) {
    console.error(`draft gate FAILED: https://${name}.kylieski.workers.dev`)
    console.error(`reason: ${error.message}`)
    if (flags.includes('--delete-on-failure')) {
      try {
        await deleteIsolatedWorker(name)
      } catch (cleanupError) {
        console.error(`URGENT: cleanup failed for ${name}: ${cleanupError.message}`)
      }
    }
    throw error
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
