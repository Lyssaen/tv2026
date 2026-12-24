import { beforeEach, describe, expect, it, vi } from 'vitest'

const post = vi.fn()
let A: typeof import('@phone/lib/actions')
let R: typeof import('@phone/lib/resource')
let S: typeof import('@phone/lib/store')

beforeEach(async () => {
  vi.resetModules()
  post.mockReset()
  post.mockResolvedValue({ ok: true })
  vi.doMock('@phone/lib/api', () => ({ api: { post, get: vi.fn() } }))
  A = await import('@phone/lib/actions')
  R = await import('@phone/lib/resource')
  S = await import('@phone/lib/store')
})

const load = (data: object) =>
  R.refresh('k', () => Promise.resolve(data), new AbortController().signal)
const toast = () => S.phoneStore.get().toast
const mark = () => {
  R.patch<{ done: boolean }>('k', () => ({ done: true }))
}
const title = { kind: 'movie' as const, id: 7, sourceId: 'b' }

describe('favoris', () => {
  const flip = () => {
    mark()
    return () => R.patch<{ done: boolean }>('k', () => ({ done: false }))
  }

  it('désigne le titre par source et id, et affiche le choix tout de suite', async () => {
    await load({ done: false })
    const run = A.setFavorite(title, true, flip)
    expect(R.peek('k').data).toEqual({ done: true })
    expect(R.isBusy(A.favoriteKey(title))).toBe(true)
    await run
    expect(post).toHaveBeenCalledWith('/api/favorite', {
      kind: 'movie',
      id: 7,
      sourceId: 'b',
      favorite: true
    })
    expect(toast()).toBe('Ajouté aux favoris')
  })

  it('revient en arrière et dit pourquoi quand le PC refuse', async () => {
    await load({ done: false })
    post.mockRejectedValue(new Error('Film introuvable.'))
    await A.setFavorite(title, true, flip)
    expect(R.peek('k').data).toEqual({ done: false })
    expect(toast()).toBe('Film introuvable.')
  })
})

describe('téléchargements', () => {
  it('met un film en file dans sa source', async () => {
    await load({ done: false })
    await A.downloadMovie(7, 'b', mark)
    expect(post).toHaveBeenCalledWith('/api/download', { kind: 'movie', id: 7, sourceId: 'b' })
    expect(R.peek('k').data).toEqual({ done: true })
    expect(toast()).toBe('Téléchargement ajouté à la file')
  })

  it('met un seul épisode en file, sans la saison', async () => {
    await A.downloadEpisode(3, 204, 'a', () => {})
    expect(post.mock.calls).toEqual([
      ['/api/download', { kind: 'series', id: 204, seriesId: 3, sourceId: 'a' }]
    ])
    expect(toast()).toBe('Épisode ajouté à la file')
  })

  it('dit combien d’épisodes de la saison sont partis', async () => {
    post.mockResolvedValue({ ok: true, added: 5, skipped: 1 })
    await A.downloadSeason(3, 2, 'a', () => {})
    expect(post).toHaveBeenCalledWith('/api/download', {
      kind: 'season',
      seriesId: 3,
      seasonNumber: 2,
      sourceId: 'a'
    })
    expect(toast()).toBe('5 épisodes ajoutés à la file')
    post.mockResolvedValue({ ok: true, added: 0, skipped: 6 })
    await A.downloadSeason(3, 2, 'a', () => {})
    expect(toast()).toBe('Déjà sur le PC ou en file')
  })

  it('ne marque rien quand le PC refuse', async () => {
    await load({ done: false })
    post.mockRejectedValue(new Error('Disque plein.'))
    await A.downloadEpisode(3, 204, 'a', mark)
    expect(R.peek('k').data).toEqual({ done: false })
    expect(toast()).toBe('Disque plein.')
  })
})
