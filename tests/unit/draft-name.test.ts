import { describe, expect, it } from 'vitest'
import { assertIsolatedWorker, draftName } from '../../scripts/lib/draft-name.mjs'

describe('draftName', () => {
  it.each([
    ['blog/My_Post', 'post-my-post'],
    ['post/photos-api', 'post-photos-api'],
    ['fix/draft-preview-urls', 'post-fix-draft-preview-urls'],
    ['---Hello___WORLD---', 'post-hello-world'],
    ['a'.repeat(29) + '-suffix', 'post-' + 'a'.repeat(29)],
    ['a'.repeat(35), 'post-' + 'a'.repeat(30)],
    ['blog/0', 'post-0'],
  ])('maps %s to %s', (input, expected) => {
    expect(draftName(input)).toBe(expected)
    expect(() => assertIsolatedWorker(expected)).not.toThrow()
  })

  it.each(['', 'post/', 'blog/---', '🎉'])('refuses empty slugs: %s', input => {
    expect(() => draftName(input)).toThrow()
  })
})

describe('isolated worker boundaries', () => {
  it.each(['post-gate-test', 'kio-draft-45', 'kio-a-1', 'post-' + 'a'.repeat(30)])('allows %s', name => {
    expect(() => assertIsolatedWorker(name)).not.toThrow()
  })

  it.each(['kylieis-online', 'kylieis-online-preview', 'photos-api', '', 'post-', 'post-a-',
    'post-' + 'a'.repeat(31), 'kio--45', 'kio-foo-0', 'kio-foo-45;echo', '../post-a', 'post-a\n'])('refuses %s', name => {
    expect(() => assertIsolatedWorker(name)).toThrow()
  })
})
