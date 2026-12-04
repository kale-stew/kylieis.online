import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function makeTaskTemp(prefix) {
  const parent = path.join(os.tmpdir(), 'opencode')
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 })
  return fs.mkdtempSync(path.join(parent, prefix))
}
