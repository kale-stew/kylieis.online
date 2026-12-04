import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { assertSharedPreviewSafe } from '../../scripts/lib/preview-guard.mjs'
import { makeTaskTemp } from '../../scripts/lib/temp-dir.mjs'

test('shared preview guard against real git state', t => {
  const temp = makeTaskTemp('kio-guard-test-')
  t.after(() => fs.rmSync(temp, { recursive: true }))
  const git = (...args) => execFileSync('git', args, {
    cwd: temp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.com' },
  }).trim()
  git('init', '--initial-branch=main')
  fs.mkdirSync(path.join(temp, 'content'))
  const post = path.join(temp, 'content/post.md')
  fs.writeFileSync(post, 'published fixture\n')
  git('add', '.')
  git('commit', '-m', 'initial fixture')
  git('remote', 'add', 'origin', temp)
  assert.doesNotThrow(() => assertSharedPreviewSafe(git))
  git('switch', '-c', 'fix/test')
  assert.doesNotThrow(() => assertSharedPreviewSafe(git))
  fs.writeFileSync(post, 'unpublished fixture\n')
  assert.throws(() => assertSharedPreviewSafe(git))
  git('add', 'content/post.md')
  assert.throws(() => assertSharedPreviewSafe(git))
  fs.writeFileSync(post, 'published fixture\n')
  git('add', 'content/post.md')
  assert.doesNotThrow(() => assertSharedPreviewSafe(git))
  const untracked = path.join(temp, 'content/untracked.md')
  fs.writeFileSync(untracked, 'untracked fixture\n')
  assert.throws(() => assertSharedPreviewSafe(git), /untracked files:\ncontent\//)
  fs.writeFileSync(path.join(temp, '.gitignore'), 'content/untracked.md\n')
  assert.throws(() => assertSharedPreviewSafe(git), /untracked files:\ncontent\//)
  fs.unlinkSync(untracked)
  git('remote', 'set-url', 'origin', path.join(temp, 'missing'))
  assert.throws(() => assertSharedPreviewSafe(git))
})

test('shared preview guard also blocks unpublished content on main', t => {
  const temp = makeTaskTemp('kio-guard-main-test-')
  t.after(() => fs.rmSync(temp, { recursive: true }))
  const env = { ...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.com' }
  const remote = path.join(temp, 'origin.git')
  const work = path.join(temp, 'work')
  execFileSync('git', ['init', '--bare', '--initial-branch=main', remote], { stdio: 'ignore' })
  fs.mkdirSync(work)
  const git = (...args) => execFileSync('git', args, { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env }).trim()
  git('init', '--initial-branch=main')
  git('remote', 'add', 'origin', remote)
  fs.mkdirSync(path.join(work, 'content'))
  const post = path.join(work, 'content/post.md')
  fs.writeFileSync(post, 'published fixture\n')
  git('add', '.')
  git('commit', '-m', 'initial fixture')
  git('push', 'origin', 'main')
  assert.equal(git('branch', '--show-current'), 'main')
  assert.doesNotThrow(() => assertSharedPreviewSafe(git))

  fs.writeFileSync(post, 'uncommitted draft\n')
  assert.throws(() => assertSharedPreviewSafe(git))
  git('checkout', '--', 'content/post.md')

  const untracked = path.join(work, 'content/draft.md')
  fs.writeFileSync(untracked, 'untracked draft\n')
  assert.throws(() => assertSharedPreviewSafe(git), /untracked files:\ncontent\//)

  git('add', 'content/draft.md')
  git('commit', '-m', 'unpushed draft')
  assert.throws(() => assertSharedPreviewSafe(git))

  git('push', 'origin', 'main')
  assert.doesNotThrow(() => assertSharedPreviewSafe(git))
})

test('shared preview guard covers public/ images and names the offending paths', t => {
  const temp = makeTaskTemp('kio-guard-public-test-')
  t.after(() => fs.rmSync(temp, { recursive: true }))
  const env = { ...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.com' }
  const remote = path.join(temp, 'origin.git')
  const work = path.join(temp, 'work')
  execFileSync('git', ['init', '--bare', '--initial-branch=main', remote], { stdio: 'ignore' })
  fs.mkdirSync(work)
  const git = (...args) => execFileSync('git', args, { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env }).trim()
  git('init', '--initial-branch=main')
  git('remote', 'add', 'origin', remote)
  fs.mkdirSync(path.join(work, 'content'))
  fs.mkdirSync(path.join(work, 'public/images'), { recursive: true })
  fs.writeFileSync(path.join(work, 'content/post.md'), 'published fixture\n')
  const image = path.join(work, 'public/images/published.png')
  fs.writeFileSync(image, 'published image\n')
  git('add', '.')
  git('commit', '-m', 'initial fixture')
  git('push', 'origin', 'main')
  assert.doesNotThrow(() => assertSharedPreviewSafe(git))

  fs.writeFileSync(image, 'replaced with a draft image\n')
  assert.throws(() => assertSharedPreviewSafe(git), /differs from origin\/main:\npublic\/images\/published\.png/)
  git('checkout', '--', 'public/images/published.png')

  fs.writeFileSync(path.join(work, 'public/images/draft.png'), 'draft image\n')
  assert.throws(() => assertSharedPreviewSafe(git), /untracked files:\npublic\/images\/draft\.png/)
})
