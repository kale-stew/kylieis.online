// Keep local deploys, Actions, and branch teardown on the same naming rules.
export function draftName(branch) {
  if (typeof branch !== 'string') throw new Error('a branch or draft name is required')
  const slug = branch
    .replace(/^(blog|post)\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '')
  if (!slug) throw new Error('draft name must contain a letter or number')
  return `post-${slug}`
}

// A conventional-commit or verb prefix only counts as a whole word, so titles
// like "address ..." or "testing ..." keep their first word intact.
const TITLE_PREFIX = /^(?:fix|feat|chore|docs|refactor|test|ci|style|perf|build|revert|rewrite|add|update|remove|delete)(?:\([^)]*\))?(?:!?:\s*|\s+)/i

// PR preview workers: kio-<first meaningful title word>-<PR number>. Teardown
// matches every kio-*-<number>, so a renamed title never strands a worker.
export function previewName(title, prNumber) {
  const number = Number(prNumber)
  if (!Number.isSafeInteger(number) || number < 1 || String(number) !== String(prNumber).trim()) {
    throw new Error('a positive PR number is required')
  }
  const firstLine = String(title ?? '').split(/\r?\n/, 1)[0]
  const word = (firstLine.replace(TITLE_PREFIX, '').trim().split(/\s+/)[0] ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 12)
    .replace(/^-+|-+$/g, '')
  const name = `kio-${word || `pr${number}`}-${number}`
  assertIsolatedWorker(name)
  return name
}

export function assertIsolatedWorker(name) {
  if (!/^(?:post-[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?|kio-[a-z0-9](?:[a-z0-9-]{0,10}[a-z0-9])?-[1-9][0-9]*)$/.test(name)) {
    throw new Error('refusing a worker name outside the isolated draft/PR namespaces')
  }
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('/draft-name.mjs')) {
  const [mode, ...args] = process.argv.slice(2)
  console.log(mode === '--preview' ? previewName(args[0], args[1]) : draftName(mode))
}
