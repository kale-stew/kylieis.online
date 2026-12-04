export function assertSharedPreviewSafe(git) {
  if (git('branch', '--show-current') === 'main') return
  // Fetch failures, a missing base, and ignored/untracked content all fail closed.
  git('fetch', 'origin', 'main')
  git('diff', '--quiet', 'origin/main', '--', 'content/')
  if (git('ls-files', '--others', '--', 'content/')) throw new Error('untracked content files')
}
