export function assertSharedPreviewSafe(git) {
  // Applies on main too: a local main can hold uncommitted, untracked, or
  // unpushed draft content. Fetch failures and a missing base fail closed.
  git('fetch', 'origin', 'main')
  git('diff', '--quiet', 'origin/main', '--', 'content/')
  if (git('ls-files', '--others', '--', 'content/')) throw new Error('untracked content files')
}
