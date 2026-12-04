import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { assertSharedPreviewSafe } from './lib/preview-guard.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()

try {
  assertSharedPreviewSafe(git)
} catch (error) {
  console.error('refusing shared public preview: content/ and public/ must match origin/main exactly (no local edits, untracked files, or unpushed commits); use deploy:draft for drafts')
  console.error(error.message)
  process.exit(1)
}

execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' })
execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--env', 'preview'], {
  cwd: ROOT, stdio: 'inherit',
})
