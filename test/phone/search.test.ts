import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogItem, SearchResponse } from '@shared/types/phoneApi'
import { createSearch, recentSearches, scopeFor, type SearchParams } from '@phone/lib/search'

const movie = (id: number, title = `film ${id}`, sourceId = 'a'): CatalogItem => ({
  id,
  sourceId,
  title,
  image: null,
  rating: null,
  year: null,
  local: false,
  lang: null
})

function response(movies: CatalogItem[], total = movies.length, page = 1): SearchResponse {
  return {
    movies,
    series: [],
    live: [],
    library: [],
    totals: { movies: total, series: 0, live: 0, library: 0 },
    scope: 'movie',
    page,
    pageSize: 30
  }
}

/** Un PC dont chaque demande attend qu'on y réponde. */
function fakePc() {
  const calls: {
    params: SearchParams
    signal: AbortSignal
    ok: (r: SearchResponse) => Promise<void>
    fail: (message: string) => Promise<void>
  }[] = []
  const fetch = (params: SearchParams, signal: AbortSignal): Promise<SearchResponse> =>
    new Promise((resolve, reject) => {
      const settle = async (run: () => void): Promise<void> => {
        run()
        await vi.advanceTimersByTimeAsync(0)
      }
      calls.push({
        params,
        signal,
        ok: (r) => settle(() => resolve(r)),
        fail: (message) => settle(() => reject(new Error(message)))
      })
    })
  return { calls, fetch }
}

const wait = (ms = 300): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

function setup() {
  const pc = fakePc()
  return { ...pc, search: createSearch({ fetch: pc.fetch, delayMs: 300 }) }
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('portée', () => {
  it('cherche d’abord dans la rubrique ouverte', () => {
    expect([scopeFor('home'), scopeFor('movies'), scopeFor('live'), scopeFor('mine')]).toEqual([
      'all',
      'movie',
      'live',
      'library'
    ])
    expect(scopeFor('series')).toBe('series')
  })
})

describe('recherche', () => {
  it('attend la fin de la saisie, et ne demande rien pour un texte vide', async () => {
    const { search, calls } = setup()
    search.set('   ', 'all')
    await wait()
    search.set('m', 'all')
    await wait(200)
    search.set('ma', 'all')
    await wait(299)
    expect(calls).toHaveLength(0)
    await wait(1)
    expect(calls.map((c) => c.params.q)).toEqual(['ma'])
    search.set('', 'all')
    await wait()
    expect(calls).toHaveLength(1)
    expect(search.get()).toMatchObject({ q: '', data: null, loading: false, error: null })
  })

  it('une réponse lente ne remplace pas la recherche suivante', async () => {
    const { search, calls } = setup()
    search.set('ma', 'movie')
    await wait()
    search.set('marée', 'movie')
    expect(calls[0]!.signal.aborted).toBe(true)
    await wait()
    await calls[1]!.ok(response([movie(2, 'Marée')]))
    await calls[0]!.ok(response([movie(1, 'Matin')]))
    expect(search.get().data?.movies.map((m) => m.title)).toEqual(['Marée'])
    expect(search.get().loading).toBe(false)
  })

  it('ni pendant la frappe suivante, ni après l’effacement', async () => {
    const { search, calls } = setup()
    search.set('ma', 'movie')
    await wait()
    search.set('mar', 'movie')
    await calls[0]!.ok(response([movie(1)]))
    expect(search.get()).toMatchObject({ data: null, loading: true })
    await wait()
    search.clear()
    await calls[1]!.ok(response([movie(1)]))
    expect(search.get()).toMatchObject({ q: '', data: null, loading: false })
  })

  it('élargit à tout sans retaper', async () => {
    const { search, calls } = setup()
    search.set('marée', 'movie')
    await wait()
    await calls[0]!.ok(response([]))
    search.set('marée', 'all')
    expect(search.get().data).toBeNull()
    await wait()
    expect(calls[1]!.params).toMatchObject({ q: 'marée', scope: 'all', page: '1' })
  })

  it('cherche dans la source demandée, et recommence quand elle change', async () => {
    const { search, calls } = setup()
    search.set('marée', 'all', 'master')
    await wait()
    await calls[0]!.ok(response([movie(1)]))
    search.set('marée', 'all', 'mix')
    await wait()
    expect(calls.map((c) => c.params.source)).toEqual(['master', 'mix'])
  })

  it('ne redemande rien au retour d’une fiche', async () => {
    const { search, calls } = setup()
    search.set('marée', 'movie', 'master')
    await wait()
    await calls[0]!.ok(response([movie(1)]))
    search.set('marée ', 'movie', 'master')
    await wait()
    expect(calls).toHaveLength(1)
    expect(search.get().data?.movies).toHaveLength(1)
  })

  it('ajoute la page suivante sans doublon, et s’arrête au total', async () => {
    const { search, calls } = setup()
    search.set('film', 'movie')
    await wait()
    await calls[0]!.ok(response([movie(1), movie(2)], 3))
    search.more()
    search.more()
    expect(calls).toHaveLength(2)
    expect(calls[1]!.params.page).toBe('2')
    await calls[1]!.ok(response([movie(2), movie(2, 'autre source', 'b')], 3, 2))
    expect(search.get().data?.movies.map((m) => `${m.sourceId}${m.id}`)).toEqual(['a1', 'a2', 'b2'])
    search.more()
    expect(calls).toHaveLength(2)
  })

  it('ne pagine pas « tout » : chaque type s’ouvre dans sa portée', async () => {
    const { search, calls } = setup()
    search.set('film', 'all')
    await wait()
    await calls[0]!.ok(response([movie(1)], 40))
    search.more()
    expect(calls).toHaveLength(1)
  })

  it('ne laisse pas les résultats d’un autre texte sous un échec', async () => {
    const { search, calls } = setup()
    search.set('ma', 'movie')
    await wait()
    await calls[0]!.ok(response([movie(1)]))
    search.set('marée', 'movie')
    await wait()
    await calls[1]!.fail('PC injoignable.')
    expect(search.get()).toMatchObject({ data: null, error: 'PC injoignable.' })
  })

  it('dit l’échec et recommence à la demande', async () => {
    const { search, calls } = setup()
    search.set('film', 'movie')
    await wait()
    await calls[0]!.fail('PC injoignable.')
    expect(search.get()).toMatchObject({ error: 'PC injoignable.', loading: false })
    search.retry()
    await wait()
    await calls[1]!.ok(response([movie(1), movie(2)], 9))
    expect(search.get().error).toBeNull()
    search.more()
    await calls[2]!.fail('Délai dépassé.')
    expect(search.get().data?.movies).toHaveLength(2)
    search.retry()
    expect(calls[3]!.params.page).toBe('2')
  })
})

describe('recherches récentes', () => {
  function storage(value?: string) {
    const items = new Map(value === undefined ? [] : [['tv2026_recent_q', value]])
    return {
      items,
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, v: string) => void items.set(key, v),
      removeItem: (key: string) => void items.delete(key)
    }
  }

  it('relit et complète les recherches de l’ancienne page', () => {
    const store = storage(JSON.stringify(['dune', 'marée', 'M6']))
    const recent = recentSearches(store)
    expect(recent.list()).toEqual(['dune', 'marée', 'M6'])
    recent.add('  Marée ')
    expect(recent.list()).toEqual(['Marée', 'dune', 'M6'])
    for (const q of ['un', 'deux', 'trois', 'quatre']) recent.add(q)
    expect(recent.list()).toEqual(['quatre', 'trois', 'deux', 'un', 'Marée', 'dune'])
    expect(JSON.parse(store.items.get('tv2026_recent_q')!)).toHaveLength(6)
    recent.clear()
    expect(recent.list()).toEqual([])
  })

  it('ignore le vide, une valeur abîmée et un stockage refusé', () => {
    expect(recentSearches(storage('{"a":1}')).list()).toEqual([])
    expect(recentSearches(storage('abîmé')).list()).toEqual([])
    const store = storage()
    recentSearches(store).add('  ')
    expect(store.items.size).toBe(0)
    const refused = recentSearches({
      getItem: () => {
        throw new Error('refusé')
      },
      setItem: () => {
        throw new Error('refusé')
      },
      removeItem: () => {
        throw new Error('refusé')
      }
    })
    expect(() => (refused.add('x'), refused.clear())).not.toThrow()
    expect(refused.list()).toEqual([])
  })
})
