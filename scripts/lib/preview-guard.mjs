// Everything a post can pull into the public build: markdown and its images.
const GUARDED = ['content/', 'public/']

export function assertSharedPreviewSafe(git) {
  // Applies on main too: a local main can hold uncommitted, untracked, or
  // unpushed draft content. Fetch failures and a missing base fail closed.
  git('fetch', 'origin', 'main')
  const changed = git('diff', '--name-only', 'origin/main', '--', ...GUARDED)
  if (changed) throw new Error(`differs from origin/main:\n${changed}`)
  // Ignored files count too: anything on disk under these paths ships in the build.
  const untracked = git('ls-files', '--others', '--', ...GUARDED)
  if (untracked) throw new Error(`untracked files:\n${untracked}`)
}
