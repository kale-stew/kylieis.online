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

export function assertIsolatedWorker(name) {
  if (!/^(?:post-[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?|kio-[a-z0-9](?:[a-z0-9-]{0,10}[a-z0-9])?-[1-9][0-9]*)$/.test(name)) {
    throw new Error('refusing a worker name outside the isolated draft/PR namespaces')
  }
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('/draft-name.mjs')) {
  console.log(draftName(process.argv[2]))
}
