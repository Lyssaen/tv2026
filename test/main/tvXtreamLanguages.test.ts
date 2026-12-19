/**
 * The TV direct client (tizen-app/js/xtream.js) carries an ES2017 copy of the
 * language-tag parser: it must give the same answer as @shared/languages.
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { languageTagsFor } from '@shared/languages'

type TagsFn = (name: string, category: string | null) => { audio: string | null; subFr: boolean }

function loadTvParser(): TagsFn {
  const root = path.resolve(__dirname, '../..')
  const src = fs.readFileSync(path.join(root, 'tizen-app/js/xtream.js'), 'utf8')
  const store = new Map<string, string>()
  const window: Record<string, unknown> = {}
  const ctx = {
    window,
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k)
    },
    console
  }
  vm.runInNewContext(src, ctx)
  return (window.TV2026Xtream as { languageTagsFor: TagsFn }).languageTagsFor
}

/** Every title used by the shared parser's own tests, plus category cases. */
function sampleNames(): string[] {
  const root = path.resolve(__dirname, '../..')
  const src = fs.readFileSync(path.join(root, 'test/shared/languages.test.ts'), 'utf8')
  const names = new Set<string>()
  for (const m of src.matchAll(/\[\s*'((?:\\'|[^'])*)'/g)) names.add(m[1]!.replace(/\\'/g, "'"))
  return [...names]
}

describe('TV direct client language tags', () => {
  const tv = loadTvParser()
  const names = sampleNames()

  it('reads enough sample names', () => {
    expect(names.length).toBeGreaterThan(40)
  })

  it.each(names)('matches the shared parser for %s', (name) => {
    expect({ ...tv(name, null) }).toEqual(languageTagsFor(name, null))
  })

  it.each([
    ['Dune', 'FILMS VOSTFR'],
    ['Dune', 'FR - Films'],
    ['Dune VO', 'FR - Films'],
    ['Le Prénom', '|EN| Movies'],
    ['Avatar [FR]', 'FILMS MULTI']
  ])('matches with a category: %s / %s', (name, category) => {
    expect({ ...tv(name, category) }).toEqual(languageTagsFor(name, category))
  })
})
