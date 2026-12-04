import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeTaskTemp } from '../../scripts/lib/temp-dir.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const VARLOCK = path.join(ROOT, 'node_modules/varlock/bin/cli.js')
const SCHEMA = fs.readFileSync(path.join(ROOT, '.env.schema'), 'utf8')
const SECRETS = ['NOTION_API_KEY', 'NOTION_TOKEN', 'CF_IMAGES_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'GH_TOKEN']
const CANARY = 'ntn_fake-redaction-canary-123'

// Run against a copy of the schema in a temp dir, so a developer's .env.local
// and shell secrets never leak into (or change the result of) these tests.
function varlock(t, args, extraEnv = {}) {
  const dir = makeTaskTemp('kio-varlock-test-')
  t.after(() => fs.rmSync(dir, { recursive: true }))
  fs.copyFileSync(path.join(ROOT, '.env.schema'), path.join(dir, '.env.schema'))
  const env = { ...process.env, VARLOCK_TELEMETRY_DISABLED: '1', ...extraEnv }
  for (const key of [...SECRETS, '_VARLOCK_REDACT_STDOUT']) if (!(key in extraEnv)) delete env[key]
  return spawnSync(process.execPath, [VARLOCK, ...args], { cwd: dir, env, encoding: 'utf8' })
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
}

test('no script or worker code imports varlock; everything reads plain process.env', () => {
  const pattern = /from\s+['"]varlock(\/[^'"]*)?['"]|(require|import)\s*\(\s*['"]varlock(\/[^'"]*)?['"]\s*\)/
  for (const dir of ['scripts', 'src']) {
    for (const file of walk(path.join(ROOT, dir)).filter(f => /\.(m?[jt]sx?|cjs)$/.test(f))) {
      assert.doesNotMatch(fs.readFileSync(file, 'utf8'), pattern, path.relative(ROOT, file))
    }
  }
})

test('varlock is exact-pinned', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.match(pkg.devDependencies.varlock, /^\d+\.\d+\.\d+$/)
})

test('.env.schema holds no values and requires nothing', () => {
  assert.match(SCHEMA, /^# @defaultRequired=false$/m)
  assert.match(SCHEMA, /^# @defaultSensitive=false$/m)
  assert.doesNotMatch(SCHEMA, /@required/)
  for (const line of SCHEMA.split('\n').filter(l => /^[A-Z_]+=/.test(l))) {
    assert.match(line, /^[A-Z_]+=$/, `schema items must be empty: ${line.split('=')[0]}`)
  }
  for (const key of ['NOTION_API_KEY', 'CF_IMAGES_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'GH_TOKEN']) {
    assert.match(SCHEMA, new RegExp(`# @sensitive[^\\n]*\\n${key}=\\n`), `${key} must be @sensitive`)
  }
})

test('the schema validates with no secrets set', t => {
  const result = varlock(t, ['load'])
  assert.equal(result.status, 0, result.stderr + result.stdout)
})

test('the schema rejects a Notion token with the wrong prefix', t => {
  const result = varlock(t, ['load'], { NOTION_API_KEY: 'fake-redaction-canary-123' })
  assert.notEqual(result.status, 0)
})

test('varlock run redacts piped output but passes real and unlisted values to the child', t => {
  const result = varlock(t, ['run', '--', process.execPath, '-e', [
    'console.log(process.env.NOTION_API_KEY)',
    'console.error(process.env.NOTION_API_KEY)',
    `console.log(process.env.NOTION_API_KEY === ${JSON.stringify(CANARY)} ? 'child-has-real-value' : 'child-value-wrong')`,
    'console.log(process.env.KIO_UNLISTED_VAR)',
  ].join(';')], { NOTION_API_KEY: CANARY, KIO_UNLISTED_VAR: 'unlisted-passes-through' })
  assert.equal(result.status, 0, result.stderr)
  assert.ok(!result.stdout.includes(CANARY) && !result.stderr.includes(CANARY), 'canary leaked')
  assert.match(result.stdout, /child-has-real-value/)
  assert.match(result.stdout, /unlisted-passes-through/)
})

test('varlock run keeps the child exit code', t => {
  assert.equal(varlock(t, ['run', '--', process.execPath, '-e', 'process.exit(7)']).status, 7)
})
