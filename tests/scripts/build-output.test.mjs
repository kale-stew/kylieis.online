import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { resetBuildOutput } from '../../scripts/lib/build-output.mjs'
import { makeTaskTemp } from '../../scripts/lib/temp-dir.mjs'

test('every build starts empty, removing stale draft HTML and images without touching source', t => {
  const root = makeTaskTemp('kio-build-test-')
  t.after(() => fs.rmSync(root, { recursive: true }))
  const output = path.join(root, 'static')
  fs.mkdirSync(path.join(root, 'content'))
  fs.writeFileSync(path.join(root, 'content/post.md'), 'source fixture')
  resetBuildOutput(root)
  fs.mkdirSync(path.join(output, 'writing/stale-draft'), { recursive: true })
  fs.writeFileSync(path.join(output, 'writing/stale-draft/index.html'), 'stale fixture')
  fs.writeFileSync(path.join(output, 'stale-draft.jpg'), 'stale image')
  resetBuildOutput(root)
  assert.deepEqual(fs.readdirSync(output), [])
  assert.equal(fs.readFileSync(path.join(root, 'content/post.md'), 'utf8'), 'source fixture')
})

test('a symlinked output directory is refused without deleting its target', t => {
  const root = makeTaskTemp('kio-build-symlink-test-')
  t.after(() => fs.rmSync(root, { recursive: true }))
  const source = path.join(root, 'content')
  fs.mkdirSync(source)
  fs.writeFileSync(path.join(source, 'post.md'), 'source fixture')
  fs.symlinkSync(source, path.join(root, 'static'))
  assert.throws(() => resetBuildOutput(root), /symlinked static/)
  assert.equal(fs.readFileSync(path.join(source, 'post.md'), 'utf8'), 'source fixture')
})
