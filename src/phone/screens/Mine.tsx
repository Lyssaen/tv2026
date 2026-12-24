/** « Mes titres » : en cours, favoris, et les fichiers du PC et du NAS. */
import { useState, type ReactElement, type ReactNode } from 'react'
import type {
  FavoriteEntry,
  FavoritesResponse,
  LibraryOther,
  LibraryResponse,
  ResumeItem,
  ResumeResponse
} from '@shared/types/phoneApi'
import { favoriteKey, setFavorite } from '../lib/actions'
import { fmtSize, fmtTime, titleKey } from '../lib/format'
import { launch } from '../lib/launch'
import {
  isNas,
  libraryView,
  resumeCaption,
  type LibraryFilter,
  type LibrarySort
} from '../lib/mine'
import { useNav } from '../lib/nav'
import { usePageData } from '../lib/pageData'
import { isBusy, patch, useSending } from '../lib/resource'
import { openLibraryOther, resumeRequest, resumeRoute } from '../lib/series'
import { phoneStore } from '../lib/store'
import { ChannelRow } from '../ui/ChannelRow'
import { Chips } from '../ui/Chips'
import { PageState } from '../ui/PageState'
import { Block } from '../ui/Rail'
import { Empty } from '../ui/States'
import { TitleCard, TitleGrid } from '../ui/TitleCard'
import { TitleRow } from '../ui/TitleRow'

type Tab = 'resume' | 'favorites' | 'library'

const TABS = [
  { value: 'resume', label: 'En cours' },
  { value: 'favorites', label: 'Favoris' },
  { value: 'library', label: 'Bibliothèque' }
] as const
const FILTERS = [
  { value: 'all', label: 'Tous' },
  { value: 'downloads', label: 'Téléchargés' },
  { value: 'nas', label: 'NAS' }
] as const
const SORTS = [
  { value: 'recent', label: 'Récents' },
  { value: 'name', label: 'A→Z' },
  { value: 'size', label: 'Taille' }
] as const

/** Les choix faits ici, retrouvés en revenant d'une fiche. */
const chosen: { tab: Tab; filter: LibraryFilter; sort: LibrarySort } = {
  tab: 'resume',
  filter: 'all',
  sort: 'recent'
}
function useChosen<K extends keyof typeof chosen>(
  key: K
): [(typeof chosen)[K], (value: (typeof chosen)[K]) => void] {
  const [value, setValue] = useState(chosen[key])
  return [
    value,
    (next) => {
      chosen[key] = next
      setValue(next)
    }
  ]
}

export function Mine(): ReactElement {
  const [tab, setTab] = useChosen('tab')
  return (
    <>
      <Chips label="Mes titres" options={TABS} value={tab} onChange={setTab} />
      {tab === 'resume' ? <Resume /> : tab === 'favorites' ? <Favorites /> : <Library />}
    </>
  )
}

const say = (toast: string): void => phoneStore.set({ toast })
const useFavorites = () => usePageData<FavoritesResponse>('favorites', '/api/favorites')

/** Met ou retire une chaîne des favoris, et l'affiche aussitôt. */
function setLiveFavorite(entry: FavoriteEntry, favorite: boolean): void {
  // Retirée, elle reprend sa place si le PC refuse.
  let before = Infinity
  const show = (value: boolean): void =>
    patch<FavoritesResponse>('favorites', (data) => {
      const at = data.live.findIndex((f) => titleKey(f) === titleKey(entry))
      const live = data.live.filter((f) => titleKey(f) !== titleKey(entry))
      if (value) live.splice(at < 0 ? before : at, 0, entry)
      else if (at >= 0) before = at
      return { ...data, live }
    })
  void setFavorite(entry, favorite, () => {
    show(favorite)
    return () => show(!favorite)
  })
}

function LiveRow({ entry, favorite }: { entry: FavoriteEntry; favorite: boolean }): ReactElement {
  useSending()
  const { title, image, available } = entry
  return (
    <ChannelRow
      channel={{ title, image }}
      note={available ? undefined : 'Indisponible'}
      favorite={favorite}
      onPlay={() => {
        if (!available) return say('Cette chaîne n’est plus dans le catalogue.')
        const { id, sourceId } = entry
        void launch({
          title,
          payload: { type: 'live', id, ...(sourceId ? { sourceId } : {}) }
        })
      }}
      onFavorite={() => {
        if (!isBusy(favoriteKey(entry))) setLiveFavorite(entry, !favorite)
      }}
    />
  )
}

function Resume(): ReactElement {
  const { data, error, retry } = usePageData<ResumeResponse>('resume', '/api/resume')
  const favorites = useFavorites().data?.live ?? []
  const { push } = useNav()
  if (!data) return <PageState error={error} onRetry={retry} />
  if (data.items.length === 0) {
    return <Empty>Rien à reprendre pour l’instant. Choisis un film ou une série.</Empty>
  }
  const titles = data.items.filter((i) => i.kind !== 'live')
  const channels = data.items.filter((i) => i.kind === 'live')
  const open = (item: ResumeItem): void => {
    const route = resumeRoute(item)
    if (route) push(route)
    else void launch(resumeRequest(item))
  }
  return (
    <>
      {titles.length > 0 && (
        <TitleGrid>
          {titles.map((item) => (
            <TitleCard
              key={titleKey(item)}
              title={item.title}
              image={item.image}
              caption={resumeCaption(item)}
              progress={item.durationSecs ? item.positionSecs / item.durationSecs : 0}
              onOpen={() => open(item)}
            />
          ))}
        </TitleGrid>
      )}
      {channels.length > 0 && (
        <div className="mt-[22px] first:mt-0">
          <Block title="Chaînes récentes">
            {channels.map(({ id, sourceId, title, image }) => {
              const entry: FavoriteEntry = {
                kind: 'live',
                id,
                sourceId,
                title,
                image,
                available: true
              }
              return (
                <LiveRow
                  key={titleKey(entry)}
                  entry={entry}
                  favorite={favorites.some((f) => titleKey(f) === titleKey(entry))}
                />
              )
            })}
          </Block>
        </div>
      )}
    </>
  )
}

function Favorites(): ReactElement {
  const { data, error, retry } = useFavorites()
  if (!data) return <PageState error={error} onRetry={retry} />
  const { movies, series, live } = data
  if (!movies.length && !series.length && !live.length) {
    return <Empty>Aucun favori. Ouvre un film ou une série et touche « Favori ».</Empty>
  }
  return (
    <div>
      {movies.length > 0 && (
        <Block title="Films">
          <FavoriteGrid entries={movies} />
        </Block>
      )}
      {series.length > 0 && (
        <Block title="Séries">
          <FavoriteGrid entries={series} />
        </Block>
      )}
      {live.length > 0 && (
        <Block title="Chaînes">
          {live.map((entry) => (
            <LiveRow key={titleKey(entry)} entry={entry} favorite />
          ))}
        </Block>
      )}
    </div>
  )
}

/** Un favori retiré du catalogue ne s'ouvre plus : il se retire d'ici. */
function FavoriteGrid({ entries }: { entries: FavoriteEntry[] }): ReactElement {
  const { push } = useNav()
  useSending()
  const remove = (entry: FavoriteEntry): void => {
    const list = entry.kind === 'movie' ? 'movies' : 'series'
    const before = entries
    void setFavorite(entry, false, () => {
      patch<FavoritesResponse>('favorites', (data) => ({
        ...data,
        [list]: data[list].filter((f) => titleKey(f) !== titleKey(entry))
      }))
      return () => patch<FavoritesResponse>('favorites', (data) => ({ ...data, [list]: before }))
    })
  }
  return (
    <TitleGrid>
      {entries.map((entry) => {
        const { kind, id, sourceId, title, image, available } = entry
        return (
          <div key={titleKey(entry)} className="min-w-0">
            <TitleCard
              title={title}
              image={image}
              caption={available ? entry.sourceName : 'Indisponible'}
              onOpen={() => {
                if (!available) return say('Ce titre n’est plus dans le catalogue.')
                push({ page: kind === 'series' ? 'series' : 'movie', id, sourceId })
              }}
            />
            {!available && (
              <button
                type="button"
                aria-label={`Retirer ${title} des favoris`}
                disabled={isBusy(favoriteKey(entry))}
                onClick={() => remove(entry)}
                className="min-h-11 w-full rounded-lg text-[13px] font-semibold text-accent-hover"
              >
                Retirer
              </button>
            )}
          </div>
        )
      })}
    </TitleGrid>
  )
}

const where = (source: string): string | false => isNas(source) && 'NAS'
const caption = (...parts: (string | false | null | undefined)[]): string =>
  parts.filter(Boolean).join(', ')

function Library(): ReactElement {
  const { data, error, retry } = usePageData<LibraryResponse>('library', '/api/library')
  const [filter, setFilter] = useChosen('filter')
  const [sort, setSort] = useChosen('sort')
  const { push, openSheet } = useNav()
  if (!data) return <PageState error={error} onRetry={retry} />
  if (!data.movies.length && !data.series.length && !data.others.length) {
    return <Empty>Aucun fichier sur le PC ni sur le NAS.</Empty>
  }
  const { movies, series, others } = libraryView(data, filter, sort)
  const block = (title: string, count: number, children: ReactNode): ReactNode =>
    count > 0 && <Block title={title}>{children}</Block>
  const otherCaption = (o: LibraryOther): string =>
    caption(
      o.kind === 'recording' ? 'Enregistrement' : o.seriesName,
      fmtSize(o.sizeBytes),
      where(o.source)
    )
  return (
    <>
      <Chips label="Provenance" options={FILTERS} value={filter} onChange={setFilter} />
      <Chips label="Tri" options={SORTS} value={sort} onChange={setSort} />
      {!movies.length && !series.length && !others.length && <Empty>Rien avec ce filtre.</Empty>}
      {block(
        'Films',
        movies.length,
        <TitleGrid>
          {movies.map((m) => (
            <TitleCard
              key={m.libraryId}
              title={m.title}
              image={m.image}
              caption={caption(
                m.resumeSecs > 0 && `À ${fmtTime(m.resumeSecs)}`,
                fmtSize(m.sizeBytes),
                where(m.source)
              )}
              progress={m.progressPct / 100}
              onOpen={() => push({ page: 'libraryMovie', libraryId: m.libraryId })}
            />
          ))}
        </TitleGrid>
      )}
      {block(
        'Séries',
        series.length,
        <TitleGrid>
          {series.map((s) => (
            <TitleCard
              key={s.key}
              title={s.title}
              image={s.image}
              caption={caption(
                `${s.episodes.length} ${s.episodes.length > 1 ? 'épisodes' : 'épisode'}`,
                fmtSize(s.totalSizeBytes)
              )}
              onOpen={() => push({ page: 'librarySeries', key: s.key })}
            />
          ))}
        </TitleGrid>
      )}
      {block(
        'Autres fichiers',
        others.length,
        others.map((o) => (
          <TitleRow
            key={o.libraryId}
            title={o.title}
            image={o.image}
            caption={otherCaption(o)}
            // Pas de fiche : on demande l'écran, puis ça part.
            onOpen={() => openSheet('target', { play: openLibraryOther(o) })}
          />
        ))
      )}
    </>
  )
}
