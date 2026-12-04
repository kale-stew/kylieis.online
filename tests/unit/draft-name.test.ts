import { describe, expect, it } from 'vitest'
import { assertIsolatedWorker, draftName, previewName } from '../../scripts/lib/draft-name.mjs'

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

describe('previewName', () => {
  it.each([
    ['fix: disable draft version urls and verify access gates', 45, 'kio-disable-45'],
    ['feat(ci)!: Pin Runners', 7, 'kio-pin-7'],
    ['Add photos page', 3, 'kio-photos-3'],
    ['address book redesign', 3, 'kio-address-3'],
    ['testing the waters', 3, 'kio-testing-3'],
    ['update', 9, 'kio-update-9'],
    ['chore: ---', 12, 'kio-pr12-12'],
    ['fix: 🎉 emoji', 12, 'kio-pr12-12'],
    ['', 12, 'kio-pr12-12'],
    ['docs: supercalifragilistic', 8, 'kio-supercalifra-8'],
    ['fix: abcdefghijk-lmn', 8, 'kio-abcdefghijk-8'],
    ['feat: $(rm -rf ~)`id`', 4, 'kio-rm-4'],
    ['first line\nsecond line', '21', 'kio-first-21'],
  ])('maps %j (#%s) to %s', (title, number, expected) => {
    expect(previewName(title, number)).toBe(expected)
    expect(() => assertIsolatedWorker(expected)).not.toThrow()
  })

  it.each([0, -1, 1.5, '45;echo', '', undefined])('refuses PR number %j', number => {
    expect(() => previewName('fix: thing', number as number)).toThrow()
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
