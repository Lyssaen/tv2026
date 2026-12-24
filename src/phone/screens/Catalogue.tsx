/** « Films » et « Séries » : la grille d'affiches, ses filtres et son chargement continu. */
import { useEffect, useSyncExternalStore, type ReactElement } from 'react'
import type { CatalogItem } from '@shared/types/phoneApi'
import { Spinner } from '@renderer/components/ui/Spinner'
import { catalogues, isChosen, SORTS, type BrowseFilters, type BrowseList } from '../lib/browse'
import { titleKey } from '../lib/format'
import { useNav } from '../lib/nav'
import { loadState, usePhone } from '../lib/store'
import { BackToTop } from '../ui/BackToTop'
import { Chip, Chips } from '../ui/Chips'
import { IconChevronDown } from '../ui/icons'
import { Empty, ErrorState, PosterSkeletons } from '../ui/States'
import { TITLE_GRID, TitleCard } from '../ui/TitleCard'
import { WindowedGrid } from '../ui/WindowedGrid'

const AUDIO: readonly { value: BrowseFilters['audio']; label: string }[] = [
  { value: '', label: 'Toutes' },
  { value: 'fr', label: 'VF' },
  { value: 'vo', label: 'VO' },
  { value: 'multi', label: 'Multi' }
]

export const ALL_CATEGORIES = 'Toutes les catégories'

/** La liste d'une rubrique, ouverte sur la source choisie et le dernier catalogue. */
export function useBrowseList(list: BrowseList) {
  // Avant `/api/state`, la source n'est que supposée.
  const source = usePhone((s) => (s.server ? s.sourceScope : null))
  const updatedAt = usePhone((s) => s.refresh?.finishedAt ?? null)
  useEffect(() => list.open(source, updatedAt), [list, source, updatedAt])
  return useSyncExternalStore(list.subscribe, list.get, list.get)
}

export function Catalogue({ kind }: { kind: 'movie' | 'series' }): ReactElement {
  const list = catalogues[kind]
  const { filters, data, categories, loading, error } = useBrowseList(list)
  const { push, openSheet } = useNav()
  // Sans l'état, la liste n'a même pas été demandée.
  const stateError = usePhone((s) => (s.server ? null : s.stateError))
  const items = (data?.items ?? []) as CatalogItem[]
  const category = categories.find((c) => isChosen(c, filters))?.name ?? ALL_CATEGORIES
  const filtered = Boolean(filters.categoryId || filters.audio || filters.subFr)

  return (
    <>
      <div className="short:flex short:items-start">
        <div className="flex gap-2 px-4 pt-1 pb-2.5 max-[359px]:flex-wrap short:min-w-0 short:flex-1 short:pr-0">
          <button
            type="button"
            aria-label={`Catégorie : ${category}`}
            onClick={() => openSheet('category', { kind })}
            className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-full border border-gray-700 px-4 text-left text-sm font-semibold max-[359px]:basis-full"
          >
            <span className="truncate">{category}</span>
            <IconChevronDown size={18} className="flex-none text-gray-400" />
          </button>
          <select
            aria-label="Trier"
            value={filters.sort}
            onChange={(e) => list.filter({ sort: e.target.value })}
            className="min-h-11 flex-none rounded-full border border-gray-700 bg-surface px-3 text-sm font-semibold"
          >
            {SORTS[kind].map((sort) => (
              <option key={sort.value} value={sort.value}>
                {sort.label}
              </option>
            ))}
          </select>
        </div>
        <Chips
          label="Langue"
          options={AUDIO}
          value={filters.audio}
          onChange={(audio) => list.filter({ audio })}
        >
          <Chip pressed={filters.subFr} onClick={() => list.filter({ subFr: !filters.subFr })}>
            ST FR
          </Chip>
        </Chips>
      </div>

      {!data ? (
        stateError ? (
          <ErrorState message={stateError} onRetry={() => void loadState()} />
        ) : error ? (
          <ErrorState message={error} onRetry={list.retry} />
        ) : (
          <PosterSkeletons count={12} />
        )
      ) : items.length === 0 ? (
        <Empty>
          {filtered
            ? 'Aucun titre avec ces filtres.'
            : 'Le catalogue est vide. Mets-le à jour depuis le menu.'}
        </Empty>
      ) : (
        <>
          <WindowedGrid
            items={items}
            itemKey={(item) => titleKey({ kind, ...item })}
            className={TITLE_GRID}
            onNearEnd={list.more}
          >
            {({ id, sourceId, sourceName, title, image, local, localEpisodes }) => (
              <TitleCard
                even
                title={title}
                image={image}
                badge={local || localEpisodes ? 'Sur le PC' : sourceName}
                onOpen={() => push({ page: kind, id, sourceId })}
              />
            )}
          </WindowedGrid>
          {error && <ErrorState message={error} onRetry={list.retry} />}
          {loading && (
            <div
              role="status"
              aria-label="Chargement de la suite"
              className="flex justify-center py-6 text-gray-400"
            >
              <Spinner size={24} />
            </div>
          )}
          <BackToTop />
        </>
      )}
    </>
  )
}
