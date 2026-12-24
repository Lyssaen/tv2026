/** « Mes titres » : filtres et tris de la bibliothèque, légende d'une reprise. */
import type { LibraryResponse, ResumeItem } from '@shared/types/phoneApi'
import { fmtDur, fmtTime } from './format'

export type LibraryFilter = 'all' | 'downloads' | 'nas'
export type LibrarySort = 'recent' | 'name' | 'size'

/** `52 min`, `1 h 02`. */
export const fmtLength = (secs: number | null | undefined): string =>
  fmtDur(secs).replace('h', ' h ')

/**
 * La source `extra` désigne le NAS, comme sur l'ancienne page. Le type partagé ne
 * la connaît pas : le serveur ne l'envoie pas encore.
 */
export const isNas = (source: string): boolean => source === 'extra'

export function libraryView(
  { movies, series, others }: LibraryResponse,
  filter: LibraryFilter,
  sort: LibrarySort
): LibraryResponse {
  const kept = ({ source }: { source: string }): boolean =>
    filter === 'all' || isNas(source) === (filter === 'nas')
  const sorted = <T extends { title: string; addedAt?: number }>(
    items: T[],
    size: (item: T) => number | null
  ): T[] =>
    [...items].sort((a, b) => {
      if (sort === 'name') return a.title.localeCompare(b.title, 'fr')
      if (sort === 'size') return (size(b) ?? 0) - (size(a) ?? 0)
      return (b.addedAt ?? 0) - (a.addedAt ?? 0)
    })
  return {
    movies: sorted(movies.filter(kept), (m) => m.sizeBytes),
    // Le PC ne dit pas d'où vient une série : comme avant, aucune sous « NAS ».
    series: filter === 'nas' ? [] : sorted(series, (s) => s.totalSizeBytes),
    others: sorted(others.filter(kept), (o) => o.sizeBytes)
  }
}

/** Sous l'affiche d'une reprise. */
export function resumeCaption({ nextUp, positionSecs, durationSecs }: ResumeItem): string {
  if (nextUp) return 'Épisode suivant'
  const left = durationSecs ? durationSecs - positionSecs : 0
  return left >= 60 ? `Reste ${fmtLength(left)}` : `À ${fmtTime(positionSecs)}`
}
