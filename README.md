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

## test

```bash
npm test                  # worker/Vitest tests + Node script/CLI tests
npm run test:unit
npm run test:integration
npm run test:e2e
```

script tests use Node because they exercise real git repositories and spawn a
local Wrangler server; worker and pure-helper tests run in the Workers test pool.
