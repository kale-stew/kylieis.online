import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

test('PR deploy and teardown share a non-cancelling lock', () => {
  for (const file of ['deploy-preview.yml', 'teardown-draft.yml']) {
    const workflow = fs.readFileSync(new URL(`../../.github/workflows/${file}`, import.meta.url), 'utf8')
    assert.ok(workflow.includes('group: preview-pr-${{ github.event.pull_request.number }}'), file)
    assert.match(workflow, /cancel-in-progress: false/, file)
    assert.doesNotMatch(workflow, /cancel-in-progress: true/, file)
  }
})

test('draft deploy and branch teardown also serialize without cancellation', () => {
  const deploy = fs.readFileSync(new URL('../../.github/workflows/deploy-draft.yml', import.meta.url), 'utf8')
  const teardown = fs.readFileSync(new URL('../../.github/workflows/teardown-draft.yml', import.meta.url), 'utf8')
  assert.ok(deploy.includes('group: draft-${{ github.ref }}'))
  assert.ok(teardown.includes('group: draft-refs/heads/${{ github.event.ref }}'))
  assert.match(deploy, /cancel-in-progress: false/)
  assert.doesNotMatch(deploy, /cancel-in-progress: true/)
})

test('PR preview names come from the shared helper, not inline shell', () => {
  const workflow = fs.readFileSync(new URL('../../.github/workflows/deploy-preview.yml', import.meta.url), 'utf8')
  assert.ok(workflow.includes('node scripts/lib/draft-name.mjs --preview "$TITLE" "$PR_NUMBER"'))
  assert.ok(workflow.indexOf('actions/setup-node') < workflow.indexOf('draft-name.mjs --preview'))
  assert.doesNotMatch(workflow, /sed -E|cut -c/)
})

test('the gate still runs, with cleanup, when the deploy step fails', () => {
  for (const file of ['deploy-draft.yml', 'deploy-preview.yml']) {
    const workflow = fs.readFileSync(new URL(`../../.github/workflows/${file}`, import.meta.url), 'utf8')
    const deploy = workflow.match(/- name: deploy[^\n]*\n\s+id: deploy\n/)
    assert.ok(deploy, `${file}: deploy step needs id: deploy`)
    const gate = workflow.slice(workflow.indexOf('verify-draft-gate.mjs') - 400, workflow.indexOf('verify-draft-gate.mjs'))
    assert.match(gate, /if: always\(\) && steps\.deploy\.outcome != 'skipped'/, file)
    assert.ok(workflow.indexOf('id: deploy') < workflow.indexOf('verify-draft-gate.mjs'), file)
  }
})

test('no workflow relies on pull_request_target, which GitHub blocks on public repos', () => {
  const dir = new URL('../../.github/workflows/', import.meta.url)
  for (const file of fs.readdirSync(dir)) {
    assert.doesNotMatch(fs.readFileSync(new URL(file, dir), 'utf8'), /^\s*pull_request_target:/m, file)
  }
})

test('PR teardown runs default-branch code and skips fork PRs', () => {
  const workflow = fs.readFileSync(new URL('../../.github/workflows/teardown-draft.yml', import.meta.url), 'utf8')
  assert.match(workflow, /pull_request:\n\s+types: \[closed\]/)
  assert.ok(workflow.includes("github.event.pull_request.head.repo.full_name == github.repository"))
  assert.equal(workflow.match(/ref: \$\{\{ github\.event\.repository\.default_branch \}\}/g)?.length, 2)
})
