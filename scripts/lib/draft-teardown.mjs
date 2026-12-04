import { draftName } from './draft-name.mjs'

// Attempt every worker even if one is refused or fails, then report them all.
export async function deleteAll(names, deleteWorker) {
  const failures = []
  for (const name of names) {
    try {
      await deleteWorker(name)
    } catch (error) {
      failures.push(`${name}: ${error.message}`)
    }
  }
  if (failures.length) throw new Error(`teardown failed for ${failures.length} worker(s):\n${failures.join('\n')}`)
}

export async function teardownTargets({ eventName, event, github, api }) {
  let matches
  if (eventName === 'pull_request_target' && event.action === 'closed') {
    const number = event.pull_request?.number
    if (!Number.isSafeInteger(number) || number < 1) throw new Error('invalid PR number')
    const pr = await github(`pulls/${number}`)
    if (pr.state !== 'closed') throw new Error('PR is no longer closed; refusing teardown')
    // Titles can change. Inventory every isolated name for this PR, not just
    // the worker its final title would imply.
    const pattern = new RegExp(`^kio-[a-z0-9][a-z0-9-]{0,11}-${number}$`)
    matches = worker => pattern.test(worker.id)
  } else if (eventName === 'delete' && event.ref_type === 'branch' && /^(blog|post)\//.test(event.ref)) {
    const name = draftName(event.ref)
    // Slugs truncate. Preserve workers used by another live branch, including
    // a branch recreated after this deletion event was queued.
    for (let page = 1; ; page++) {
      const branches = await github(`branches?per_page=100&page=${page}`)
      if (!Array.isArray(branches)) throw new Error('invalid GitHub branch inventory')
      if (branches.some(branch => /^(blog|post)\//.test(branch.name) && draftName(branch.name) === name)) {
        throw new Error(`live branch still maps to ${name}; refusing teardown`)
      }
      if (branches.length < 100) break
    }
    matches = worker => worker.id === name
  } else {
    throw new Error('unsupported teardown event')
  }
  const workers = await api('scripts')
  if (!Array.isArray(workers)) throw new Error('invalid worker inventory')
  return workers.filter(matches).map(worker => worker.id)
}
