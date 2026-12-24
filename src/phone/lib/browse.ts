/**
 * Les catalogues : ce qu'on demande à `/api/browse`, et les pages déjà chargées,
 * gardées hors de React. On les retrouve en revenant d'une fiche, avec leurs
 * filtres, et la page reprend sa hauteur.
 */
import type { BrowseResponse, CategoryItem } from '@shared/types/phoneApi'
import { api } from './api'
import { titleKey } from './format'

export type BrowseKind = 'movie' | 'series' | 'live'

export interface BrowseFilters {
  source: string
  categoryId: string
  /** `champ:sens`, voir `SORTS`. */
  sort: string
  audio: '' | 'fr' | 'vo' | 'multi'
  subFr: boolean
}

export const PAGE_SIZE = 30

/** Les tris de l'ancienne page ; le premier est celui par défaut. */
export const SORTS: Record<BrowseKind, readonly { value: string; label: string }[]> = {
  movie: [
    { value: 'addedAt:desc', label: 'Récents' },
    { value: 'name:asc', label: 'Titre A→Z' },
    { value: 'rating:desc', label: 'Mieux notés' },
    { value: 'year:desc', label: 'Par année' }
  ],
  series: [
    { value: 'lastModified:desc', label: 'Récents' },
    { value: 'name:asc', label: 'Titre A→Z' },
    { value: 'rating:desc', label: 'Mieux notées' },
    { value: 'year:desc', label: 'Par année' }
  ],
  live: [
    { value: 'number:asc', label: 'Ordre' },
    { value: 'name:asc', label: 'Nom A→Z' }
  ]
}

export function browseParams(
  kind: BrowseKind,
  { source, categoryId, sort, audio, subFr }: BrowseFilters,
  page: number
): Record<string, string> {
  const [sortBy, sortDir] = sort.split(':')
  const titles = kind !== 'live'
  return {
    kind,
    source,
    ...(categoryId ? { categoryId } : {}),
    ...(sortBy ? { sortBy } : {}),
    ...(sortDir ? { sortDir } : {}),
    ...(titles && audio ? { audio } : {}),
    ...(titles && subFr ? { subFr: '1' } : {}),
    page: String(page),
    pageSize: String(PAGE_SIZE)
  }
}

/** La page suivante à la suite des précédentes, sans titre en double (source + id). */
export function mergePage(prev: BrowseResponse | null, next: BrowseResponse): BrowseResponse {
  const seen = new Set<string>()
  const items = [...(prev?.items ?? []), ...next.items].filter((item) => {
    const key = titleKey({ kind: next.kind, sourceId: item.sourceId, id: item.id })
    return !seen.has(key) && Boolean(seen.add(key))
  })
  return { ...next, items } as BrowseResponse
}

export interface BrowseView {
  filters: BrowseFilters
  /** Toutes les pages lues ; `null` tant que la première n'est pas arrivée. */
  data: BrowseResponse | null
  /** Gardées pendant qu'un filtre recharge la liste. */
  categories: CategoryItem[]
  loading: boolean
  error: string | null
  /** Il n'y a plus rien à demander. */
  done: boolean
}

export interface BrowseList {
  readonly kind: BrowseKind
  get(): BrowseView
  subscribe(listener: () => void): () => void
  /**
   * La liste est à l'écran. Elle repart de la page 1 si la source ou `version`
   * (la dernière mise à jour du catalogue) a changé, ou si rien n'a pu être lu.
   */
  open(source: string, version?: number): void
  filter(patch: Partial<Omit<BrowseFilters, 'source'>>): void
  /** La page suivante. Sans effet pendant une lecture, après un échec ou à la fin. */
  more(): void
  retry(): void
}

export type BrowseLoad = (
  params: Record<string, string>,
  signal: AbortSignal
) => Promise<BrowseResponse>

export function createBrowseList(kind: BrowseKind, load: BrowseLoad): BrowseList {
  const listeners = new Set<() => void>()
  let view: BrowseView = {
    filters: { source: '', categoryId: '', sort: SORTS[kind][0]!.value, audio: '', subFr: false },
    data: null,
    categories: [],
    loading: false,
    error: null,
    done: false
  }
  let version = 0
  let request: AbortController | null = null

  const set = (patch: Partial<BrowseView>): void => {
    view = { ...view, ...patch }
    listeners.forEach((listener) => listener())
  }

  async function read(page: number): Promise<void> {
    const controller = new AbortController()
    request = controller
    set({ loading: true, error: null })
    let next: BrowseResponse
    try {
      next = await load(browseParams(kind, view.filters, page), controller.signal)
    } catch (e) {
      if (!controller.signal.aborted) set({ loading: false, error: (e as Error).message })
      return
    }
    // Un filtre a changé depuis : cette page est d'une autre liste.
    if (controller.signal.aborted) return
    const { categoryId } = view.filters
    if (page === 1 && categoryId && !next.categories.some((c) => c.id === categoryId)) {
      view = { ...view, filters: { ...view.filters, categoryId: '' } }
      return reload()
    }
    const data = mergePage(view.data, next)
    const added = data.items.length - (view.data?.items.length ?? 0)
    set({
      data,
      categories: next.categories,
      loading: false,
      // Une page sans rien de neuf arrête aussi : sinon on demanderait sans fin.
      done: added === 0 || next.page * next.pageSize >= next.total
    })
  }

  function reload(): Promise<void> {
    request?.abort()
    view = { ...view, data: null, done: false }
    return read(1)
  }

  const more = (): void => {
    const { data, loading, error, done } = view
    if (data && !loading && !error && !done) void read(data.page + 1)
  }

  return {
    kind,
    get: () => view,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    open(source, at = 0) {
      if (source !== view.filters.source || at !== version) {
        version = at
        view = { ...view, filters: { ...view.filters, source } }
        void reload()
      } else if (!view.data && !view.loading) void reload()
    },
    filter(patch) {
      const filters = { ...view.filters, ...patch }
      const keys = Object.keys(patch) as (keyof BrowseFilters)[]
      if (keys.every((key) => filters[key] === view.filters[key])) return
      view = { ...view, filters }
      void reload()
    },
    more,
    retry() {
      const { data, error } = view
      if (!error) return
      if (data) void read(data.page + 1)
      else void reload()
    }
  }
}

const pcList = (kind: BrowseKind): BrowseList =>
  createBrowseList(kind, (params, signal) =>
    api.get<BrowseResponse>('/api/browse', params, { signal })
  )

/** Les listes de la page, une par rubrique. */
export const catalogues: Record<BrowseKind, BrowseList> = {
  movie: pcList('movie'),
  series: pcList('series'),
  live: pcList('live')
}

/**
 * Les rangées à rendre, de `from` à `to` exclu. `above` : ce qui est déjà passé
 * au-dessus de l'écran ; `margin` : ce qu'on prépare de part et d'autre.
 */
export function windowRange({
  above,
  height,
  row,
  rows,
  margin
}: {
  above: number
  height: number
  row: number
  rows: number
  margin: number
}): { from: number; to: number } {
  const from = Math.max(0, Math.min(Math.floor((above - margin) / row), rows - 1))
  const to = Math.max(from + 1, Math.min(Math.ceil((above + height + margin) / row), rows))
  return { from, to }
}
