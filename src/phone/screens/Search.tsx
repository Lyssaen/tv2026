/**
 * La recherche : le champ reste au-dessus du clavier, les résultats sont rangés
 * par type. Le texte, la portée et les résultats restent en revenant d'une fiche.
 */
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactElement
} from 'react'
import type {
  CatalogItem,
  ChannelItem,
  FavoriteEntry,
  FavoritesResponse,
  SearchLibraryHit,
  SearchResponse
} from '@shared/types/phoneApi'
import { IconSearch, IconX } from '@renderer/components/ui/icons'
import { fmtSize, titleKey } from '../lib/format'
import { isLiked } from '../lib/home'
import { useNav } from '../lib/nav'
import { usePageData } from '../lib/pageData'
import { pageSearch, recentSearches, scopeFor, type Scope } from '../lib/search'
import { episodeCode } from '../lib/series'
import { loadState, usePhone } from '../lib/store'
import { browserStorage } from '../lib/target'
import { Button, IconButton } from '../ui/Button'
import { Chips } from '../ui/Chips'
import { Frame } from '../ui/Frame'
import { IconChevronLeft } from '../ui/icons'
import { LiveRow } from '../ui/LiveRow'
import { PageState } from '../ui/PageState'
import { Block, Rail } from '../ui/Rail'
import { Empty, ErrorState } from '../ui/States'
import { TitleCard, TitleGrid } from '../ui/TitleCard'
import { TitleRow } from '../ui/TitleRow'
import { chooseLiveTab } from './Live'
import { setGuideQuery } from './Guide'

const SCOPES: readonly { value: Scope; label: string }[] = [
  { value: 'all', label: 'Tout' },
  { value: 'movie', label: 'Films' },
  { value: 'series', label: 'Séries' },
  { value: 'live', label: 'Chaînes' },
  { value: 'library', label: 'Bibliothèque' }
]
/** Dans « Tout », les listes restent courtes. */
const ROWS = 5

const recent = recentSearches({
  ...browserStorage,
  removeItem: (key) => localStorage.removeItem(key)
})

/** La recherche ouverte : une nouvelle page repart d'un champ vide. */
const visit: { pageId: string; text: string; scope: Scope; allSources: boolean } = {
  pageId: '',
  text: '',
  scope: 'all',
  allSources: false
}

/** La partie de l'écran que le clavier laisse : iOS ne réduit pas la page. */
function useAboveKeyboard(): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties>()
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = (): void => {
      // Zoomé, l'écran visible n'est pas la place laissée par le clavier.
      if (viewport.scale > 1.01) return setStyle(undefined)
      setStyle({ height: viewport.height, transform: `translateY(${viewport.offsetTop}px)` })
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])
  return style
}

export function Search(): ReactElement {
  const { pageId, section, back } = useNav()
  if (visit.pageId !== pageId) {
    Object.assign(visit, { pageId, text: '', scope: scopeFor(section), allSources: false })
    pageSearch.clear()
  }
  const [{ text, scope, allSources }, setState] = useState({ ...visit })
  const change = (patch: Partial<typeof visit>): void => {
    Object.assign(visit, patch)
    setState({ ...visit })
  }
  const chosen = usePhone((s) => (s.server ? s.sourceScope : null))
  const source = chosen !== null && allSources ? 'mix' : chosen
  useEffect(() => {
    if (source !== null) pageSearch.set(text, scope, source)
  }, [text, scope, source])
  const style = useAboveKeyboard()

  return (
    <Frame
      style={style}
      top={
        <div className="pt-2">
          <Chips
            label="Chercher dans"
            options={SCOPES}
            value={scope}
            onChange={(next) => change({ scope: next })}
          />
        </div>
      }
      bottom={
        <form
          role="search"
          className="mx-auto flex max-w-[860px] items-center gap-1.5 px-3 pt-2 pb-safe-12 short:pt-1 short:pb-safe-6"
          onSubmit={(e) => {
            e.preventDefault()
            recent.add(text)
            ;(document.activeElement as HTMLElement).blur()
          }}
        >
          <IconButton label="Retour" onClick={back}>
            <IconChevronLeft />
          </IconButton>
          <div className="flex min-h-[52px] min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface-overlay pr-1.5 pl-[18px] focus-within:ring-2 focus-within:ring-accent">
            <IconSearch size={22} strokeWidth={2} className="flex-none text-gray-300" />
            <input
              type="search"
              enterKeyHint="search"
              aria-label="Rechercher"
              placeholder="Film, série, chaîne…"
              // Le clavier ne doit pas cacher les résultats qu'on retrouve.
              autoFocus={!text}
              value={text}
              onChange={(e) => {
                document.querySelector('main')!.scrollTop = 0
                change({ text: e.target.value })
              }}
              className="h-11 min-w-0 flex-1 bg-transparent text-base focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {text && (
              <IconButton label="Effacer" onClick={() => change({ text: '' })}>
                <IconX size={20} />
              </IconButton>
            )}
          </div>
        </form>
      }
    >
      {text.trim() ? <Results change={change} /> : <Recent onChoose={(q) => change({ text: q })} />}
    </Frame>
  )
}

function Recent({ onChoose }: { onChoose: (q: string) => void }): ReactElement {
  const [list, setList] = useState(recent.list)
  if (list.length === 0) return <Empty>Tape le nom d’un film, d’une série ou d’une chaîne.</Empty>
  return (
    <Block
      title="Recherches récentes"
      action={{
        label: 'Effacer tout',
        onClick: () => {
          recent.clear()
          setList([])
        }
      }}
    >
      {list.map((q) => (
        <button
          key={q}
          type="button"
          onClick={() => onChoose(q)}
          className="flex min-h-12 w-full items-center gap-3 px-4 text-left"
        >
          <IconSearch size={18} className="flex-none text-gray-400" />
          <span className="truncate">{q}</span>
        </button>
      ))}
    </Block>
  )
}

const count = (n: number): string => `${n} ${n > 1 ? 'résultats' : 'résultat'}`

function Results({ change }: { change: (patch: Partial<typeof visit>) => void }): ReactElement {
  const { data, loading, error, q, scope, source } = useSyncExternalStore(
    pageSearch.subscribe,
    pageSearch.get,
    pageSearch.get
  )
  const stateError = usePhone((s) => (s.server ? null : s.stateError))

  if (stateError) return <ErrorState message={stateError} onRetry={() => void loadState()} />
  if (!data) return <PageState error={error ?? undefined} onRetry={pageSearch.retry} />
  const { totals } = data
  const nothing = !totals.movies && !totals.series && !totals.live && !totals.library
  return (
    <div>
      {nothing && !loading && !error && (
        <Nothing q={q} scope={scope} source={source} change={change} />
      )}
      <Found data={data} change={change} />
      {error && <ErrorState message={error} onRetry={pageSearch.retry} />}
      {loading && <PageState onRetry={pageSearch.retry} />}
      {scope === 'live' && !nothing && <ToGuide q={q} />}
    </div>
  )
}

function Nothing({
  q,
  scope,
  source,
  change
}: {
  q: string
  scope: Scope
  source: string
  change: (patch: Partial<typeof visit>) => void
}): ReactElement {
  const several = usePhone((s) => (s.server?.connections.length ?? 0) > 1)
  return (
    <>
      <Empty>Rien trouvé pour « {q} ».</Empty>
      <div className="flex flex-col items-center gap-2 px-4">
        {several && source !== 'mix' && (
          <Button tone="secondary" onClick={() => change({ allSources: true })}>
            Chercher dans toutes les sources
          </Button>
        )}
        {scope !== 'all' && (
          <Button tone="secondary" onClick={() => change({ scope: 'all' })}>
            Chercher partout
          </Button>
        )}
        {(scope === 'all' || scope === 'live') && <ToGuide q={q} />}
      </div>
    </>
  )
}

/** Les chaînes se cherchent par leur nom ; les programmes, dans le guide. */
function ToGuide({ q }: { q: string }): ReactElement | null {
  const guide = usePhone((s) => s.server?.guideAvailable !== false)
  const { push } = useNav()
  if (!guide || q.length < 2) return null
  return (
    <div className="flex justify-center px-4 pt-2">
      <Button
        tone="secondary"
        onClick={() => {
          setGuideQuery(q)
          chooseLiveTab('guide')
          push({ page: 'section', section: 'live' })
        }}
      >
        Chercher dans le Guide TV
      </Button>
    </div>
  )
}

/** Les résultats par type, avec leur total. */
function Found({
  data,
  change
}: {
  data: SearchResponse
  change: (patch: Partial<typeof visit>) => void
}): ReactElement {
  const { movies, series, live, library, totals, scope } = data
  const favorites = usePageData<FavoritesResponse>('favorites', '/api/favorites')
  const all = scope === 'all'

  const section = (
    type: Scope,
    title: string,
    total: number,
    shown: number,
    children: ReactElement
  ): ReactElement | false => {
    if (shown === 0) return false
    const more = total > shown
    return (
      <Block
        title={title}
        action={
          all && more ? { label: count(total), onClick: () => change({ scope: type }) } : undefined
        }
      >
        {!(all && more) && (
          <p className="-mt-2 px-4 pb-2 text-[13px] text-gray-400">{count(total)}</p>
        )}
        {children}
        {more && !all && (
          <div className="flex justify-center px-4 pt-3">
            <Button tone="secondary" onClick={pageSearch.more}>
              Voir plus
            </Button>
          </div>
        )}
      </Block>
    )
  }

  return (
    <>
      {section(
        'movie',
        'Films',
        totals.movies,
        movies.length,
        <Posters kind="movie" items={movies} grid={!all} />
      )}
      {section(
        'series',
        'Séries',
        totals.series,
        series.length,
        <Posters kind="series" items={series} grid={!all} />
      )}
      {section(
        'live',
        'Chaînes',
        totals.live,
        all ? Math.min(live.length, ROWS) : live.length,
        <Channels
          items={all ? live.slice(0, ROWS) : live}
          favorites={favorites.data?.live ?? null}
        />
      )}
      {section(
        'library',
        'Bibliothèque',
        totals.library,
        all ? Math.min(library.length, ROWS) : library.length,
        <Files items={all ? library.slice(0, ROWS) : library} />
      )}
    </>
  )
}

const remember = (): void => recent.add(visit.text)

function Posters({
  kind,
  items,
  grid
}: {
  kind: 'movie' | 'series'
  items: CatalogItem[]
  grid: boolean
}): ReactElement {
  const { push } = useNav()
  const Layout = grid ? TitleGrid : Rail
  return (
    <Layout>
      {items.map(({ id, sourceId, sourceName, title, image, local }) => (
        <TitleCard
          key={titleKey({ kind, sourceId, id })}
          title={title}
          image={image}
          badge={local ? 'Sur le PC' : sourceName}
          onOpen={() => {
            remember()
            push({ page: kind, id, sourceId })
          }}
        />
      ))}
    </Layout>
  )
}

function Channels({
  items,
  favorites
}: {
  items: ChannelItem[]
  favorites: FavoriteEntry[] | null
}): ReactElement {
  return (
    <>
      {items.map(({ id, sourceId, sourceName, title, image }) => {
        const entry: FavoriteEntry = {
          kind: 'live',
          id,
          sourceId,
          sourceName,
          title,
          image,
          available: true
        }
        return (
          <LiveRow
            key={titleKey(entry)}
            entry={entry}
            favorite={isLiked(entry, favorites)}
            onLaunch={remember}
          />
        )
      })}
    </>
  )
}

/** Un film a sa fiche ; un autre fichier demande l'écran puis part. */
function Files({ items }: { items: SearchLibraryHit[] }): ReactElement {
  const { push, openSheet } = useNav()
  return (
    <>
      {items.map((hit) => {
        const code =
          hit.season !== null && hit.episode !== null ? episodeCode(hit.season, hit.episode) : null
        const title = code ? [hit.seriesName, code].filter(Boolean).join(' ') : hit.title
        return (
          <TitleRow
            key={hit.libraryId}
            title={title}
            image={hit.image}
            caption={[
              hit.kind === 'recording' ? 'Enregistrement' : code && hit.title,
              fmtSize(hit.sizeBytes)
            ]
              .filter(Boolean)
              .join(', ')}
            onOpen={() => {
              remember()
              if (hit.kind === 'movie') {
                return push({ page: 'libraryMovie', libraryId: hit.libraryId })
              }
              openSheet('target', {
                play: { title, payload: { type: 'library', id: hit.libraryId } }
              })
            }}
          />
        )
      })}
    </>
  )
}
