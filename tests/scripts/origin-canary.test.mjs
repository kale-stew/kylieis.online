import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeTaskTemp } from '../../scripts/lib/temp-dir.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

test('canary covers worker-generated and asset-first responses in Wrangler', { timeout: 45_000 }, async t => {
  const temp = makeTaskTemp('kio-canary-test-')
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8'))
  config.main = path.join(ROOT, config.main)
  config.assets.directory = path.join(ROOT, 'public')
  delete config.routes
  delete config.env
  delete config.d1_databases
  delete config.services
  const configPath = path.join(temp, 'wrangler.json')
  fs.writeFileSync(configPath, JSON.stringify(config))
  const child = spawn(process.execPath, [
    path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js'), 'dev',
    '--config', configPath, '--local', '--ip', '127.0.0.1', '--port', '0',
    '--persist-to', path.join(temp, 'state'),
  ], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none', WRANGLER_SEND_METRICS: 'false' } })
  t.after(async () => {
    if (child.exitCode === null) {
      const exited = once(child, 'exit')
      child.kill('SIGTERM')
      await exited
    }
    fs.rmSync(temp, { recursive: true })
  })
  const base = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('local Wrangler did not become ready')), 30_000)
    const onData = chunk => {
      const match = chunk.toString().match(/Ready on (http:\/\/127\.0\.0\.1:\d+)/)
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.once('error', error => { clearTimeout(timeout); reject(error) })
    child.once('exit', code => { clearTimeout(timeout); reject(new Error(`local Wrangler exited (${code})`)) })
  })
  for (const pathname of ['/api/health', '/favicon.ico']) {
    const response = await fetch(`${base}${pathname}`, { signal: AbortSignal.timeout(5_000) })
    assert.equal(response.status, 200, pathname)
    assert.equal(response.headers.get('x-kio-origin'), '1', pathname)
    await response.body?.cancel()
  }
})
