# [kylieis.online](https://kylieis.online)

personal site of kylie czajkowski. built with hono, running on cloudflare workers, content in markdown.

## stack

- **framework:** hono + jsx
- **platform:** cloudflare workers + d1 + static assets
- **content:** markdown posts, structured data in d1
- **search:** workers-based search with sqlite `like` queries
- **styles:** plain css

## develop

```bash
npm install
npm run dev        # wrangler dev
npm run build      # static assets
npm run deploy     # build + wrangler deploy
```

## draft previews

use `npm run deploy:draft -- --name=my-draft` for an isolated Access-protected
preview. local draft deployment requires `CLOUDFLARE_API_TOKEN` in the process
environment for deployment and automatic cleanup if gate verification fails.
provide it through your existing local credential setup; never commit a token.

the shared `npm run deploy:preview` target is public, not a draft preview. it
refuses to deploy, on any branch including `main`, unless `content/` and `public/` match
freshly fetched `origin/main`: no local edits, untracked files, or unpushed
commits. every build clears generated `static/` output first.

version URLs are explicitly disabled for every target. after deploying, the
draft pipeline checks Access and disabled version URLs using
`scripts/verify-draft-gate.mjs`. gate failures, including network errors, fail the
run and attempt to delete only the affected isolated worker without force.
Access protects rendered previews, not draft markdown pushed to this public repo.

## script secrets

the node scripts read config from plain `process.env`. `.env.schema` documents
every var they use, types it, and marks tokens `@sensitive` with
[varlock](https://varlock.dev). it holds no values. `npm run draft:pull` and
`npm run deploy:draft` run through `varlock run`, which validates the schema and
redacts sensitive values from piped or redirected output (interactive terminals
pass through unredacted). put local values in a gitignored `.env.local` at the
repo root (each worktree needs its own copy). shell values still win over
`.env.local`, so an exported var in your shell profile overrides it.

```bash
# .env.local (gitignored; never commit)
NOTION_API_KEY=
CF_IMAGES_API_TOKEN=     # only for notion-hosted images
CLOUDFLARE_API_TOKEN=    # scoped token for local deploy:draft
```

```bash
npx varlock load          # validate; nothing is required, so this passes with no secrets
npx varlock load --agent  # redacted json
```

optional local leak check, once `npm install` has run on a branch that includes varlock:

```bash
npx varlock scan --install-hook   # writes .git/hooks/pre-commit (not shared, not enforced)
```

the hook only knows the secret values present in the environment at commit
time (your shell or `.env.local`), so commits from a gui client without them
scan for nothing. it runs `npm exec -- varlock scan`, so it needs varlock in
the checkout's `node_modules`; without it, npm may fetch an unpinned copy.

## test

```bash
npm test                  # worker/Vitest tests + Node script/CLI tests
npm run test:unit
npm run test:integration
npm run test:e2e
```

script tests use Node because they exercise real git repositories and spawn a
local Wrangler server; worker and pure-helper tests run in the Workers test pool.
