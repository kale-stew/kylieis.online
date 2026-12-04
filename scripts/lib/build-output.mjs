import fs from 'node:fs'
import path from 'node:path'

export function resetBuildOutput(root) {
  const output = path.join(root, 'static')
  // static/ is generated output, never authored content. Refuse a symlink so
  // cleaning cannot accidentally operate on a directory outside this checkout.
  if (fs.lstatSync(output, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error('refusing to clean a symlinked static directory: static/ must be a real directory inside this checkout so the build cannot delete files elsewhere')
  }
  fs.rmSync(output, { recursive: true, force: true })
  fs.mkdirSync(output)
}
