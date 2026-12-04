import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { draftName } from './lib/draft-name.mjs'
import { makeTaskTemp } from './lib/temp-dir.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const WRANGLER = path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js')

function run(command, args, options = {}) {
  console.log(`> ${command} ${args.join(' ')}`)
  return execFileSync(command, args, { cwd: ROOT, stdio: 'inherit', ...options })
}
const wrangler = (args, options) => run(process.execPath, [WRANGLER, ...args], options)
const capture = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }

async function main() {
  const args = process.argv.slice(2)
  if (args.length > 1 || args.some(arg => !/^--name=.+$/.test(arg))) {
    throw new Error('usage: npm run deploy:draft -- --name=<name>')
  }
  // Cleanup on a failed gate needs the same token as CI, not a second auth store.
  if (!process.env.CLOUDFLARE_API_TOKEN) throw new Error('CLOUDFLARE_API_TOKEN is required for deploy and fail-closed cleanup')
  const input = args[0]?.slice('--name='.length) || execFileSync('git', ['branch', '--show-current'], { cwd: ROOT, encoding: 'utf8' }).trim()
  const workerName = draftName(input)
  const url = `https://${workerName}.kylieski.workers.dev`
  console.log(`\ndraft deploy: ${url}`)

  run('npm', ['run', 'build'], { env: { ...process.env, DRAFT: '1' } })
  wrangler(['d1', 'migrations', 'apply', 'kylieis-online-db-preview', '--remote', '--env', 'preview'])

  const temp = makeTaskTemp('kio-draft-')
  const configPath = path.join(ROOT, 'wrangler-draft.jsonc')
  let ownsConfig = false
  try {
    const published = path.join(temp, 'published.json')
    try {
      fs.writeFileSync(published, wrangler([
        'd1', 'execute', 'kylieis-online-db', '--remote', '--json',
        '--command', 'SELECT id FROM posts WHERE draft = 0 OR draft IS NULL',
      ], capture))
    } catch {
      console.warn('could not read published posts; preview posts will all be drafts')
    }
    const seedPath = path.join(temp, 'seed.sql')
    fs.writeFileSync(seedPath, run(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/seed-db.mjs'], {
      ...capture, env: { ...process.env, DRAFT: '1', PUBLISHED_IDS_FILE: published },
    }))
    wrangler(['d1', 'execute', 'kylieis-online-db-preview', '--remote', '--env', 'preview', '--file', seedPath])

    const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8'))
    config.name = workerName
    config.workers_dev = true
    config.preview_urls = false
    config.d1_databases[0].database_id = '77521670-d5ba-43af-bd95-c4370dfcba4b'
    config.d1_databases[0].database_name = 'kylieis-online-db-preview'
    delete config.routes
    delete config.env
    try {
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2), { flag: 'wx' })
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      // Never overwrite: another draft deploy may be using it right now.
      throw new Error('wrangler-draft.jsonc already exists, likely left by an interrupted deploy. if no other draft deploy is running, delete it and retry')
    }
    ownsConfig = true

    let deployError
    try {
      wrangler(['deploy', '--config', configPath])
    } catch (error) {
      deployError = error
    }
    // A failed deploy can still have uploaded a version; check and clean up anyway.
    run(process.execPath, ['scripts/verify-draft-gate.mjs', workerName, '--delete-on-failure'])
    if (deployError) throw deployError
    console.log(`\ndraft deployed and gate verified: ${url}`)
  } finally {
    if (ownsConfig) fs.unlinkSync(configPath)
    fs.rmSync(temp, { recursive: true })
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
