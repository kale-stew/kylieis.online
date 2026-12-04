# project context

## commit conventions

- all commit messages must use lowercase syntax only
- ex: "add search route with d1 query" not "Add search route..."
- ex: "fix: correct date formatting on now page" not "Fix:..."

## project goal

rewrite kylieis.online from vercel/next.js to cloudflare workers + static assets + d1.

key decisions:
- rendering: hybrid static + ssr
- content: markdown blog posts as files, structured data in d1
- deployment: cloudflare workers + static assets via wrangler
- frontend: hono + jsx/html templating (no client framework)
- search: workers-based search with d1 (like query)
- og images: pre-generate at build time
- styles: port emotion/css modules to plain css, keep globals.css and theme vars as-is
- now entries: `content/now.json` is the source of truth (newest first), seeded into d1 `now_entries` on every deploy. add one with `npm run now:new`; past entries live at `/now/YYYY-MM-DD`

## testing

- unit: vitest (pure functions, helpers)
- integration: vitest-pool-workers (worker routes, d1 queries)
- e2e: playwright against wrangler dev
- ci visual diff: `.github/workflows/visual-diff.yml` builds the PR, runs it under `wrangler dev` with a locally seeded d1, and screenshots key pages with playwright (`scripts/screenshot-pages.mjs`, desktop + mobile). screenshots are a workflow artifact linked from a sticky PR comment. it never targets deployed previews (those sit behind cloudflare access) and skips `blog/*` and `post/*` branches, since artifacts on this public repo are downloadable by any signed-in github user
- `npm run screenshots` does the same against a local `npm run dev`

## branches

- `main` — production, auto-deploys to kylieis.online
- `rewrite/workers` — major refactor work
- `blog/*` or `post/*` — draft blog posts, auto-deploys to isolated **draft** workers (protected by cloudflare access)
- use `fix/*` or `feat/*` for pipeline/security work; never use a draft branch prefix for infrastructure changes

## deployment targets — critical

this project has **two separate deployment targets**. using the wrong one will expose unpublished content on a shared, potentially discoverable url.

### 1. preview deployment (`npm run deploy:preview`) — never use for drafts
- **target**: `kylieis-online-preview.kylieski.workers.dev`
- **purpose**: testing production-like builds before going live
- **warning**: this is a **shared worker**. deploying here overwrites the previous preview. any draft blog posts will be publicly accessible at this url without access protection.
- **when to use**: final sanity check before production deploy. **never for drafts.**
- `deploy:preview` refuses to deploy on any branch, `main` included, unless tracked and untracked `content/` and `public/` match freshly fetched `origin/main` (a local `main` can hold uncommitted or unpushed drafts and their images)
- every build clears generated `static/` before rendering, so switching away from a draft cannot leave old draft HTML or images in a later deploy. never author files in `static/`; use `public/` for static source assets

### 2. draft deployment (`npm run deploy:draft`) — use for all blog post drafts
- **target**: isolated worker per branch (e.g., `post-photos-api.kylieski.workers.dev`)
- **purpose**: sharing specific blog posts for review without affecting preview or production
- **safe**: each draft gets its own url. drafts are protected by cloudflare access and are **not** indexed or linked from the main site.
- **when to use**: reviewing blog post drafts, sharing with editors, getting feedback before publishing.

## draft workflow

for writing new blog posts without affecting production:

```bash
# for blog post drafts:
git checkout -b blog/my-post        # create branch
git add content/my-post.md
git commit -m "blog: add my post"
npm run deploy:draft                # isolated, access-protected url for review only
# → https://post-my-post.kylieski.workers.dev

# never do this for drafts:
npm run deploy:preview              # ❌ exposes draft on shared, unprotected preview url

# for production:
git checkout main
npm run deploy                      # deploy to kylieis.online
```

### preview and draft database seeding

every preview, draft, and the shared preview worker read one d1 database (`kylieis-online-db-preview`). preview and draft seeds run with `DRAFT=1`, and only posts already published in production (read from `kylieis-online-db` into `PUBLISHED_IDS_FILE`) are seeded as visible. every other post, including one a branch adds, is seeded as draft, so it is left out of `/` and search but its static page still builds. if the production read fails, every post is seeded as draft. draft mode never prunes rows, because the database is shared. this is listing/search protection, not access control for static post pages; never deploy draft assets to the public shared preview.

### version urls and gate verification

- explicitly set `preview_urls: false` in every deployment config, including production and the public shared preview. version-prefixed hostnames do not match the Access app's `post-*` / `kio-*` patterns; never rely on omitted defaults or dashboard settings surviving redeploys
- use `scripts/lib/draft-name.mjs` for local, CI, and teardown draft worker names (`draftName`) and PR preview worker names (`previewName`, CLI `--preview`); trim edge dashes after truncating. never reimplement naming inline in a workflow
- run `node scripts/verify-draft-gate.mjs <worker-name>` after building/deploying. it checks `/`, a built post, search, and a stylesheet on the normal hostname and newest version hostname, with no credentials and no redirects. it first requires the worker's API settings to show `previews_enabled: false`, because a wrong version hostname returns the same not-found page as a disabled one. network errors fail closed
- keep `x-kio-origin: 1` on both worker responses (`src/index.ts`) and static assets (`public/_headers`). the gate checker requires its absence, the observed Access challenge on normal URLs, and the known Cloudflare not-found page on version URLs; never treat a bare 200/404 as proof of protection
- deploy scripts and Actions pass `--delete-on-failure`: a failing gate deletes only the affected isolated worker and still fails the run. the gate also runs after a failed deploy step, since a version may already be uploaded. deletion uses the account API with `force=false`; Wrangler's noninteractive dependency confirmation can otherwise authorize a force-delete. `CLOUDFLARE_API_TOKEN` is required, including for local deploys
- `.github/workflows/teardown-draft.yml` removes PR workers on PR closure (`pull_request: closed`, same-repo PRs only) and draft workers on branch deletion. teardown holds the Cloudflare token, so it checks out and runs default-branch code only; never check out the PR head there
- don't use `pull_request_target`: GitHub blocks it on public repos by default (enforced since 2026-12-02), so the run fails at startup and nothing executes
- Access protects rendered previews, not markdown pushed to this public repository or retained in git history. ask before publishing draft source, changing Access, or adding secrets

### why this matters
- preview urls may be cached, bookmarked, or scraped
- draft content could leak before you're ready
- the draft pipeline exists specifically to avoid this risk

## secrets and config

- scope: node scripts only (`scripts/*.mjs`). the worker has no secrets (bindings: `DB`, `ASSETS`, `PHOTOS_API`); don't add varlock's vite or cloudflare integrations or `varlock-wrangler`. wrangler stays the deploy tool
- `.env.schema` (committed, value-free) lists every script var. tokens are `@sensitive` and empty; never commit a value, not even a realistic fake. nothing is `@required` (`@defaultRequired=false`): ci jobs hold different subsets of secrets, so each script keeps its own missing-token check. `.gitignore` re-includes `.env.schema`; `.env` and `.env.local` stay ignored
- values: locally from a gitignored `.env.local` (preferred; one per worktree) or the shell. process env wins, then `.env.local`, then `.env`. in ci from github secrets. github already masks `secrets.*` in logs, so ci deploy steps are not wrapped in `varlock run`
- fallback contract: no code imports `varlock`; scripts read plain `process.env` and keep their defaults in code, so they run the same with the `varlock run --` prefix removed. `tests/scripts/varlock.test.mjs` enforces this. rollback = drop the `varlock run --` prefixes, the `check.yml` step, and the devDependency
- upgrades: varlock is exact-pinned. bump it only in a dedicated PR that passes the `varlock load` check step and a local `npm run draft:pull -- --dry-run`. there is no dependabot config; if a bot is added, exclude varlock. if a major breaks the cli or schema syntax, stay on the pin
- `varlock load --format json` prints sensitive values in plaintext. use `--agent` (redacted) or `json-full` (marks `isSensitive`, still plaintext) and never run the json formats in ci logs

## photos

all photos are fetched from the central **photos-api** (`photos-api.kylieski.workers.dev`). do not hard-code photo arrays in `src/content.ts` or anywhere else.

- the api is queried with `site='kylieis-online'` which returns photos tagged as either `kylieis-online` or `both`
- both `HomePage` and `AboutPage` receive `photos` from the api and convert them to the local `Photo` format
- `src/routes/dynamic.ts` fetches photos at request time for `/` and `/about`, so photo edits in photos-api go live without a redeploy. `getPhotos` never throws (failures return `[]`), and `/` must still render with zero photos: it drops the photo cards
- **the worker reaches photos-api through the `PHOTOS_API` service binding, never a bare `fetch()`.** previews and drafts live on `kylieski.workers.dev` next to photos-api, and same-zone worker-to-worker fetches fail with **cloudflare error 1042**. `getPhotos` falls back to the public url when the binding is missing or fails (node build, `wrangler dev`, tests); `vitest.config.ts` stubs the binding with a failing worker
- `/about` features one random photo from photos-api's `about` collection under the intro (`pickAboutPhoto` in `src/lib/photos-api.ts`), shared with kylies.photos/about. it includes kylies.photos-only and hidden photos, so tagging a photo `kylie` puts it in rotation on both sites. if the collection is empty or unreachable it falls back to `kylie`-tagged site photos, and with neither the figure is omitted. the featured photo is left out of the grid below. the figure never crops (the subject is often small and off-center), so portraits narrow instead
- `build-static.mjs` also builds `about/index.html`. `/about` serves that deploy-time copy only when photos-api fails or returns nothing, and the build fails when photos-api returns no photos
- to rebuild production without a new commit, run **deploy production** from the actions tab (`workflow_dispatch`, main only). re-running **check** only typechecks and tests; it never deploys
- timeline milestones that reference photos already use `photos-api.kylieski.workers.dev/img/{id}` urls directly

never add a `PHOTOS` export to `src/content.ts`. if photos are missing from the site, add them to the central photos-api and ensure they are tagged with `site='kylieis-online'` or `site='both'` in the database.

## draft access protection

all draft previews are protected by cloudflare access. to customize the login page (logo, organization name, colors):

1. cloudflare dashboard → **zero trust → reusable components → custom pages**
2. select **access login page → manage**
3. update organization name, logo, header/footer, and background color
4. save — changes apply to all access applications in the account

this controls the branding users see when accessing any draft preview url.
