/** Mettre en favori et télécharger sur le PC. Les échecs se disent dans la page. */
import type { FavoriteKind } from '@shared/types/favorites'
import { api } from './api'
import { titleKey } from './format'
import { busyWhile, write } from './resource'
import { phoneStore } from './store'

export interface FavoriteTarget {
  kind: FavoriteKind
  id: number
  sourceId?: string
}

export const favoriteKey = (title: FavoriteTarget): string => `fav:${titleKey(title)}`

/** `id` : film, épisode, ou `série:saison`. */
export const downloadKey = (
  kind: 'movie' | 'episode' | 'season',
  id: number | string,
  sourceId?: string
): string => `dl:${titleKey({ kind, id, sourceId })}`

const say = (toast: string): void => phoneStore.set({ toast })
const source = (sourceId?: string): object => (sourceId ? { sourceId } : {})

async function attempt(key: string, run: () => Promise<string>): Promise<void> {
  await busyWhile(key, async () => {
    try {
      say(await run())
    } catch (e) {
      say((e as Error).message)
    }
  })
}

/** `optimistic` montre le choix tout de suite et rend de quoi l'annuler. */
export function setFavorite(
  { kind, id, sourceId }: FavoriteTarget,
  favorite: boolean,
  optimistic: () => () => void
): Promise<void> {
  return attempt(favoriteKey({ kind, id, sourceId }), async () => {
    await write(
      () => api.post('/api/favorite', { kind, id, favorite, ...source(sourceId) }),
      optimistic
    )
    return favorite ? 'Ajouté aux favoris' : 'Retiré des favoris'
  })
}

/** `queued` inscrit « En file » dans ce qui est affiché, une fois le PC d'accord. */
function download<R>(
  key: string,
  body: object,
  queued: () => void,
  message: (reply: R) => string
): Promise<void> {
  return attempt(key, () =>
    write(async () => {
      const reply = await api.post<R>('/api/download', body)
      queued()
      return message(reply)
    })
  )
}

export const downloadMovie = (id: number, sourceId: string | undefined, queued: () => void) =>
  download(
    downloadKey('movie', id, sourceId),
    { kind: 'movie', id, ...source(sourceId) },
    queued,
    () => 'Téléchargement ajouté à la file'
  )

export const downloadEpisode = (
  seriesId: number,
  episodeId: number,
  sourceId: string | undefined,
  queued: () => void
) =>
  download(
    downloadKey('episode', episodeId, sourceId),
    { kind: 'series', id: episodeId, seriesId, ...source(sourceId) },
    queued,
    () => 'Épisode ajouté à la file'
  )

export const downloadSeason = (
  seriesId: number,
  seasonNumber: number,
  sourceId: string | undefined,
  queued: () => void
) =>
  download<{ added: number }>(
    downloadKey('season', `${seriesId}:${seasonNumber}`, sourceId),
    { kind: 'season', seriesId, seasonNumber, ...source(sourceId) },
    queued,
    ({ added }) =>
      added === 0
        ? 'Déjà sur le PC ou en file'
        : added === 1
          ? '1 épisode ajouté à la file'
          : `${added} épisodes ajoutés à la file`
  )
