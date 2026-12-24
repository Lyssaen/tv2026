/**
 * Un PC inventé pour essayer la page « Zapp » du téléphone : un serveur Node qui
 * sert `out/phone` et répond à toutes les routes de `src/shared/types/phoneApi.ts`.
 * Aucun vrai titre, fournisseur, adresse ni identifiant.
 *
 * La CSP et la lecture du dossier viennent du vrai `phoneBundle.ts` (Node retire
 * les types tout seul, dès la 22.18) : elles ne peuvent pas s'en écarter.
 */
/* global console, Buffer, URL, structuredClone */
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { loadPhoneBundle, PHONE_CSP } from '../../src/main/remoteServer/phoneBundle.ts'

/**
 * Les réponses des lectures, avec les types que la page attend.
 * @typedef {{
 *   '/api/state': () => import('../../src/shared/types/phoneApi').PhoneState,
 *   '/api/resume': () => import('../../src/shared/types/phoneApi').ResumeResponse,
 *   '/api/library': () => import('../../src/shared/types/phoneApi').LibraryResponse,
 *   '/api/favorites': () => import('../../src/shared/types/phoneApi').FavoritesResponse,
 *   '/api/browse': (query: URLSearchParams) => import('../../src/shared/types/phoneApi').BrowseResponse,
 *   '/api/search': (query: URLSearchParams) => import('../../src/shared/types/phoneApi').SearchResponse,
 *   '/api/guide/search': () => import('../../src/shared/types/phoneApi').GuideSearchResponse,
 *   '/api/for-you': () => import('../../src/shared/types/phoneApi').ForYouResponse,
 *   '/api/live/now': () => import('../../src/shared/types/phoneApi').LiveNowResponse,
 *   '/api/movie': (query: URLSearchParams) => import('../../src/shared/types/phoneApi').MovieDetail,
 *   '/api/series': (query: URLSearchParams) => import('../../src/shared/types/phoneApi').SeriesDetail
 * }} Reads
 */

const PHONE_OUT = fileURLToPath(new URL('../../out/phone', import.meta.url))
export { PHONE_CSP }

const MIN = 60
const HOUR = 3600
const now = () => Math.floor(Date.now() / 1000)

/** Les affiches des maquettes. */
const POSTERS = {
  1: '<path fill="#155e57" d="M0 0h100v150H0z"/><circle cx="68" cy="46" r="24" fill="#ffd36e"/><path fill="#0c2b28" d="M0 104l28-34 20 22 22-30 30 40v48H0z"/>',
  2: '<path fill="#ff7a59" d="M0 0h100v150H0z"/><path fill="#5a2a40" d="M14 150V62h30v88zM52 150V36h34v114z"/><path fill="#ffe597" d="M22 74h6v8h-6zM60 50h7v9h-7zM72 74h7v9h-7z"/>',
  3: '<path fill="#3a2f63" d="M0 0h100v150H0z"/><circle cx="50" cy="66" r="34" fill="#f5f2fb"/><circle cx="62" cy="58" r="30" fill="#3a2f63"/><path fill="#ff5c8a" d="M0 122h100v28H0z"/>',
  4: '<path fill="#ffd36e" d="M0 0h100v150H0z"/><path fill="#c02a59" d="M50 24l34 96H16z"/><circle cx="50" cy="88" r="12" fill="#ffd36e"/>'
}

/** 90 caractères, dont un mot très long. */
export const LONG_TITLE =
  'L’extraordinaire et interminable traversée des Hauts Plateaux anticonstitutionnellement vôtre'.slice(
    0,
    90
  )

const LONG_DETAIL =
  'Une raison bien trop longue pour tenir, même sur deux lignes, sous une petite affiche'

const CATEGORIES = [
  'Aventure',
  'Drame',
  'Comédie',
  'Policier',
  'Science-fiction',
  'Horreur',
  'Animation',
  'Documentaire',
  'Thriller',
  'Famille',
  'Western',
  'Histoire',
  'Musique',
  'Romance'
]

/**
 * @param {{ tvOnline?: boolean, tvPlaying?: boolean, longTitles?: boolean, empty?: boolean, pcOnly?: boolean, seasonStops?: boolean, failing?: boolean | string[], mix?: boolean }} [options]
 *   `mix` : la page s'ouvre sur les deux sources.
 *   `failing` : toutes les routes `/api/*` sauf `/api/state` échouent (500), ou seulement celles nommées.
 */
export async function startPhoneFixture({
  tvOnline = true,
  tvPlaying = true,
  longTitles = false,
  empty = false,
  pcOnly = false,
  seasonStops = false,
  failing = false,
  mix = false
} = {}) {
  const bundle = loadPhoneBundle(PHONE_OUT)
  if (!bundle) throw new Error('out/phone est absent : lance « npm run build:phone ».')

  /** Toutes les demandes reçues sur `/api/*`, dans l'ordre. */
  const calls = []
  const streams = new Set()
  const extras = new Map()

  const t = (title) => (longTitles ? LONG_TITLE : title)
  const poster = (n) => (longTitles ? null : `/fixture/poster-${n}.svg`)
  const list = (items) => (empty ? [] : items)

  const connections = [
    { id: 'a', name: 'Principale', isMaster: true, includeInMix: true, maxConnections: 1 },
    {
      id: 'b',
      name: longTitles ? LONG_TITLE : 'Secondaire',
      isMaster: false,
      includeInMix: true,
      maxConnections: 1
    }
  ]
  const sourceName = (id) => (id === 'b' ? { sourceName: connections[1].name } : {})

  // --- Catalogue. Le film 7 existe dans les deux sources : ce sont deux titres. ---
  const movie = (id, sourceId, title, art, extra = {}) => ({
    id,
    sourceId,
    ...sourceName(sourceId),
    title: t(title),
    categoryId: '1',
    categoryName: 'Aventure',
    image: poster(art),
    rating: 7.8,
    year: 2025,
    ext: 'mkv',
    local: false,
    lang: 'fr',
    ...extra
  })
  const movies = list([
    movie(7, 'a', 'La Marée haute', 3, { local: true }),
    // Même id de catégorie que dans « a », sous un autre nom.
    movie(7, 'b', 'Marée noire', 4, { categoryName: 'Jeunesse' }),
    movie(8, 'a', 'Trois Sommets', 4, { rating: 8.1, categoryId: '2', categoryName: 'Drame' }),
    movie(9, 'a', 'Minuit rue Basse', 2, { lang: null }),
    // De quoi charger plusieurs pages : des catégories à chercher, des affiches
    // qui manquent et des titres de 90 caractères.
    ...Array.from({ length: 126 }, (_, i) => {
      const category = i % CATEGORIES.length
      const title = i % 10 === 4 ? LONG_TITLE : `Contre-marée ${i + 1}`
      return movie(100 + i, 'a', title, (i % 4) + 1, {
        categoryId: String(category < 2 ? category + 1 : category + 20),
        categoryName: CATEGORIES[category],
        ...(i % 7 === 3 ? { image: null } : {})
      })
    })
  ])
  const serie = (id, sourceId, title, art, extra = {}) => ({
    id,
    sourceId,
    ...sourceName(sourceId),
    title: t(title),
    categoryId: '5',
    categoryName: 'Drame',
    image: poster(art),
    rating: 8.3,
    year: 2024,
    plot: 'Une bergère, un col et un hiver de trop.',
    local: false,
    localEpisodes: 0,
    lang: 'fr',
    ...extra
  })
  const series = list([
    serie(3, 'a', 'Les Hauts Plateaux', 1, { localEpisodes: 1 }),
    serie(4, 'b', 'Quai 9', 2),
    serie(5, 'a', 'Marée basse', 3)
  ])
  const channel = (id, number, title) => ({
    id,
    sourceId: 'a',
    title: t(title),
    categoryId: '9',
    categoryName: 'Général',
    image: null,
    number
  })
  const channels = list([
    channel(201, 1, 'Chaîne Une'),
    channel(207, 7, 'Ciné Sept'),
    channel(212, 12, 'Sport Douze'),
    channel(204, 4, 'Quatre Docs')
  ])
  const programmes = [
    ['Le grand journal', 20, 60],
    ['Minuit rue Basse', 45, 105],
    ['Match du soir', 90, 120],
    ['Vivre en altitude', 20, 55]
  ]

  /** Mis en file par la page. */
  const queuedEpisodes = new Set()
  const queuedMovies = new Set()
  const episodes = (season) =>
    ['Le col', 'Neige de juin', 'La bergerie', 'Refuge', 'Avalanche', 'Le retour'].map(
      (title, i) => ({
        id: season * 100 + i + 1,
        season,
        episodeNum: i + 1,
        // Plus long que le nom de la série, que la fiche ne répète pas.
        title: longTitles ? `${title} : ${LONG_TITLE}` : title,
        durationSecs: 50 * MIN,
        resumeSecs: season === 2 && i === 3 ? 1752 : 0,
        watched: season === 1 || i < 3,
        local: season === 2 && i === 4,
        queued: (season === 2 && i === 2) || queuedEpisodes.has(season * 100 + i + 1)
      })
    )

  // --- État, modifié par les commandes reçues. ---
  const favorites = new Set([
    'movie:a:7',
    'movie:a:999',
    'series:a:3',
    ...channels.map((c) => `live:a:${c.id}`)
  ])
  /** Un favori que le fournisseur a retiré du catalogue. */
  const gone = list([{ id: 999, sourceId: 'a', title: t('La Dernière Île'), image: null }])
  /** @type {import('../../src/shared/types/phoneApi').TvStatus} */
  const tv = {
    online: tvOnline,
    lastSeenAt: tvOnline ? Date.now() : null,
    player:
      tvOnline && tvPlaying && !empty
        ? {
            active: true,
            state: 'playing',
            title: t('Les Hauts Plateaux'),
            live: false,
            local: false,
            positionSecs: 1752,
            durationSecs: 3136,
            audioTrack: 'Français',
            subtitleTrack: null,
            payload: { type: 'episode', id: 204, seriesId: 3, sourceId: 'a' }
          }
        : {
            active: false,
            state: 'idle',
            title: '',
            live: false,
            local: false,
            positionSecs: 0,
            durationSecs: 0,
            audioTrack: null,
            subtitleTrack: null,
            payload: null
          }
  }
  /** @type {import('../../src/shared/types/player').PlayerStatus} */
  let player = {
    state: 'idle',
    positionSecs: 0,
    durationSecs: null,
    volume: 60,
    muted: false,
    fullscreen: false,
    source: null,
    title: null,
    recording: false
  }
  /** @type {import('../../src/shared/types/phoneApi').RefreshState} */
  let refresh = {
    running: false,
    target: null,
    step: null,
    summary: null,
    error: null,
    finishedAt: null
  }

  function sse(event, data) {
    for (const res of streams) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  class HttpError extends Error {
    constructor(status, message) {
      super(message)
      this.status = status
    }
  }
  const needTv = (body) => {
    if (body.target === 'samsung' && !tv.online) {
      throw new HttpError(409, 'La TV est hors ligne. Ouvre Zapp sur la TV, puis réessaie.')
    }
  }
  const find = (items, id, sourceId, message) => {
    const hit = items.find((i) => i.id === id && i.sourceId === (sourceId || 'a'))
    if (!hit) throw new HttpError(404, message)
    return hit
  }
  const inScope = (query) => {
    const source = query.get('source') || 'master'
    return (i) => source === 'mix' || i.sourceId === (source === 'master' ? 'a' : source)
  }
  const titleOf = ({ type, id, seriesId, sourceId }) => {
    if (type === 'movie') return find(movies, id, sourceId, 'Film introuvable.').title
    if (type === 'live') return find(channels, id, sourceId, 'Chaîne introuvable.').title
    if (type === 'episode') return find(series, seriesId, sourceId, 'Série introuvable.').title
    return t('Souvenirs de juillet')
  }

  // --- Réponses. ---
  /** @type {Reads} */
  const GET = {
    '/api/state': () => ({
      player,
      pcPayload: null,
      tizen: tv,
      refresh,
      platform: 'win32',
      canPowerOff: true,
      hlsAvailable: true,
      guideAvailable: true,
      connections,
      defaultSourceScope: mix ? 'mix' : 'master',
      counts: {
        movies: movies.length,
        series: series.length,
        live: channels.length,
        library: empty ? 0 : 6
      }
    }),
    '/api/resume': () => ({
      items: list([
        {
          kind: 'series',
          id: 204,
          seriesId: 3,
          sourceId: 'a',
          title: t('Les Hauts Plateaux S02E04'),
          image: poster(1),
          positionSecs: 1752,
          durationSecs: 3136,
          local: false
        },
        {
          kind: 'movie',
          id: 7,
          seriesId: null,
          sourceId: 'b',
          ...sourceName('b'),
          title: t('Marée noire'),
          image: poster(4),
          positionSecs: 2285,
          durationSecs: 6000,
          local: false
        },
        {
          kind: 'movie',
          id: 7,
          seriesId: null,
          sourceId: 'a',
          title: t('La Marée haute'),
          image: poster(3),
          positionSecs: 2285,
          durationSecs: 6720,
          local: true
        },
        {
          kind: 'series',
          id: 101,
          seriesId: 4,
          sourceId: 'b',
          ...sourceName('b'),
          title: t('Quai 9 S01E01'),
          image: poster(2),
          positionSecs: 0,
          durationSecs: 3000,
          local: false,
          nextUp: true
        },
        {
          kind: 'live',
          id: 207,
          seriesId: null,
          sourceId: 'a',
          title: t('Ciné Sept'),
          image: null,
          positionSecs: 0,
          durationSecs: null,
          local: false
        }
      ])
    }),
    '/api/library': () => ({
      movies: list([
        {
          libraryId: 1,
          streamId: 7,
          source: 'download',
          nas: false,
          addedAt: Date.now() - 86_400_000,
          title: t('La Marée haute'),
          image: poster(3),
          sizeBytes: 4_200_000_000,
          progressPct: 34,
          resumeSecs: 2285
        },
        {
          libraryId: 2,
          streamId: null,
          source: 'scan',
          nas: false,
          addedAt: Date.now() - 172_800_000,
          title: t('Le Phare'),
          image: null,
          sizeBytes: 1_500_000_000,
          progressPct: 0,
          resumeSecs: 0
        },
        {
          libraryId: 5,
          streamId: null,
          source: 'scan',
          nas: !pcOnly,
          addedAt: Date.now() - 259_200_000,
          title: t('Les Grèves'),
          image: poster(2),
          sizeBytes: 8_100_000_000,
          progressPct: 0,
          resumeSecs: 0
        }
      ]),
      series: list([
        {
          key: 'serie-3',
          seriesId: 3,
          title: t('Les Hauts Plateaux'),
          image: poster(1),
          totalSizeBytes: 900_000_000,
          episodes: [
            {
              libraryId: 3,
              streamId: 205,
              nas: false,
              season: 2,
              episode: 5,
              title: longTitles ? `Avalanche : ${LONG_TITLE}` : 'Avalanche',
              sizeBytes: 900_000_000,
              resumeSecs: 0,
              watched: false
            },
            {
              libraryId: 6,
              streamId: 206,
              nas: false,
              season: 2,
              episode: 6,
              title: t('Le retour'),
              sizeBytes: 800_000_000,
              resumeSecs: 0,
              watched: false
            }
          ]
        }
      ]),
      others: list([
        {
          libraryId: 4,
          kind: 'recording',
          source: 'recording',
          nas: false,
          addedAt: Date.now(),
          seriesName: null,
          image: null,
          title: t('Souvenirs de juillet'),
          sizeBytes: 700_000_000
        }
      ])
    }),
    '/api/favorites': () => {
      const pick = (kind, items) =>
        items
          .filter((i) => favorites.has(`${kind}:${i.sourceId}:${i.id}`))
          .map((i) => ({
            kind,
            id: i.id,
            sourceId: i.sourceId,
            ...sourceName(i.sourceId),
            title: i.title,
            image: i.image,
            available: !gone.includes(i)
          }))
      return {
        movies: pick('movie', [...movies, ...gone]),
        series: pick('series', series),
        live: pick('live', channels)
      }
    },
    '/api/browse': (query) => {
      const kind = query.get('kind') || 'movie'
      const all = { movie: movies, series, live: channels }[kind]
      if (!all) throw new HttpError(400, 'Type de catalogue invalide.')
      const scoped = all.filter(inScope(query))
      // Une catégorie est source + id.
      const keyOf = (i) => `${i.sourceId}:${i.categoryId}`
      const groups = new Map(scoped.map((i) => [keyOf(i), i]))
      const items = scoped.filter(
        (i) =>
          (!query.get('categoryId') || i.categoryId === query.get('categoryId')) &&
          (!query.get('categorySource') || i.sourceId === query.get('categorySource'))
      )
      const page = Number(query.get('page') || 1)
      const pageSize = Number(query.get('pageSize') || 30)
      return {
        kind,
        sortBy: query.get('sortBy') || (kind === 'live' ? 'number' : 'addedAt'),
        sortDir: query.get('sortDir') || 'desc',
        categories: [...groups].map(([key, i]) => ({
          id: i.categoryId,
          sourceId: i.sourceId,
          name: i.categoryName,
          count: scoped.filter((other) => keyOf(other) === key).length
        })),
        total: items.length,
        page,
        pageSize,
        items: items.slice((page - 1) * pageSize, page * pageSize)
      }
    },
    '/api/search': (query) => {
      const q = (query.get('q') || '').toLowerCase()
      const scope = query.get('scope') || 'all'
      const hit = (kind, items) =>
        scope === 'all' || scope === kind
          ? items.filter(inScope(query)).filter((i) => i.title.toLowerCase().includes(q))
          : []
      const found = {
        movies: hit('movie', movies),
        series: hit('series', series),
        live: hit('live', channels)
      }
      const library =
        (scope === 'all' || scope === 'library') &&
        !empty &&
        t('Souvenirs de juillet').toLowerCase().includes(q)
          ? [
              {
                libraryId: 4,
                kind: 'recording',
                source: 'recording',
                streamId: null,
                seriesId: null,
                seriesName: null,
                season: null,
                episode: null,
                title: t('Souvenirs de juillet'),
                image: null,
                sizeBytes: 700_000_000
              }
            ]
          : []
      const page = Number(query.get('page') || 1)
      const pageSize = Number(query.get('pageSize') || 12)
      const cut = (items) => items.slice((page - 1) * pageSize, page * pageSize)
      return {
        movies: cut(found.movies),
        series: cut(found.series),
        live: cut(found.live),
        library: cut(library),
        totals: {
          movies: found.movies.length,
          series: found.series.length,
          live: found.live.length,
          library: library.length
        },
        scope,
        page,
        pageSize
      }
    },
    '/api/guide/search': () => ({
      hits: list([
        {
          title: t('Match du soir'),
          description: 'En direct du stade.',
          startSecs: now() - 30 * MIN,
          endSecs: now() + HOUR,
          onAir: true,
          channels: channels.slice(2, 3)
        },
        {
          title: t('Vivre en altitude'),
          description: null,
          startSecs: now() + 2 * HOUR,
          endSecs: now() + 3 * HOUR,
          onAir: false,
          channels: channels.slice(3)
        }
      ]),
      truncated: false,
      guideFetchedAt: empty ? null : Date.now() - HOUR * 1000,
      guideProgrammes: empty ? 0 : 1200
    }),
    '/api/for-you': () => ({
      items: list([
        {
          kind: 'movie',
          id: 9,
          sourceId: 'a',
          title: t('Minuit rue Basse'),
          image: poster(2),
          reason: longTitles ? LONG_DETAIL : 'Comme Quai 9'
        },
        {
          kind: 'movie',
          id: 7,
          sourceId: 'b',
          title: t('Marée noire'),
          image: poster(3),
          reason: longTitles ? LONG_DETAIL : 'Dans tes favoris SF'
        },
        {
          kind: 'movie',
          id: 8,
          sourceId: 'a',
          title: t('Trois Sommets'),
          image: poster(4),
          reason: longTitles ? LONG_DETAIL : 'Noté 8,1'
        },
        {
          kind: 'series',
          id: 5,
          sourceId: 'a',
          title: t('Marée basse'),
          image: poster(3),
          reason: longTitles ? LONG_DETAIL : 'Une seule saison'
        }
      ])
    }),
    '/api/live/now': () => ({
      items: channels.map((c, i) => ({
        id: c.id,
        sourceId: c.sourceId,
        title: t(programmes[i][0]),
        startSecs: now() - programmes[i][1] * MIN,
        endSecs: now() + (programmes[i][2] - programmes[i][1]) * MIN
      }))
    }),
    '/api/movie': (query) => {
      const m = find(movies, Number(query.get('id')), query.get('sourceId'), 'Film introuvable.')
      return {
        id: m.id,
        sourceId: m.sourceId,
        ...sourceName(m.sourceId),
        title: m.title,
        image: m.image,
        rating: m.rating,
        tmdbRating: 7.6,
        tmdbVoteCount: 1200,
        imdbId: null,
        year: m.year,
        genre: 'Science-fiction',
        plot: 'Quand la mer cesse de redescendre, la gardienne d’un phare découvre que la lune s’est arrêtée. Elle a trois nuits pour comprendre pourquoi.',
        director: 'Inès Valmont',
        cast: 'Théo Marsan, Lou Kerbrat',
        durationSecs: 6720,
        local: m.local,
        queued: queuedMovies.has(`${m.sourceId}:${m.id}`),
        resumeSecs: m.id === 7 ? 2285 : 0,
        watched: false,
        favorite: favorites.has(`movie:${m.sourceId}:${m.id}`)
      }
    },
    '/api/series': (query) => {
      const s = find(series, Number(query.get('id')), query.get('sourceId'), 'Série introuvable.')
      return {
        id: s.id,
        sourceId: s.sourceId,
        ...sourceName(s.sourceId),
        title: s.title,
        image: s.image,
        rating: s.rating,
        year: s.year,
        genre: 'Drame',
        plot: s.plot,
        favorite: favorites.has(`series:${s.sourceId}:${s.id}`),
        seasons: [1, 2].map((n) => ({ seasonNumber: n, name: null, episodes: episodes(n) }))
      }
    }
  }

  const POST = {
    '/api/play': (body) => {
      needTv(body)
      const title = titleOf(body)
      if (body.target === 'samsung') {
        Object.assign(tv.player, {
          active: true,
          state: 'playing',
          title,
          live: body.type === 'live',
          positionSecs: body.startSecs ?? 0
        })
        sse('tizen', tv)
        return { ok: true, target: 'samsung', title, kind: 'stream' }
      }
      player = { ...player, state: 'playing', source: 'stream', title, durationSecs: 6720 }
      sse('player', player)
      return { ok: true, target: 'pc', title, kind: 'stream' }
    },
    '/api/media-link': (body) => ({
      ok: true,
      streamUrl: `${url}/media/essai`,
      vlcIosUrl: 'vlc-x-callback://x-callback-url/stream?url=essai',
      vlcAndroidUrl: 'intent://essai#Intent;package=org.videolan.vlc;end',
      title: titleOf(body),
      local: false
    }),
    '/api/hls/start': (body) => ({
      ok: true,
      sessionId: 'essai',
      client: 'safari',
      title: titleOf(body),
      local: false,
      live: body.type === 'live',
      startSecs: body.startSecs ?? 0,
      durationSecs: body.type === 'live' ? null : 6720,
      videoMode: 'copy-ts',
      audioTracks: [
        { audioOrder: 0, language: 'fre', title: 'Français', codec: 'aac', channels: 2 },
        { audioOrder: 1, language: 'eng', title: 'Anglais', codec: 'aac', channels: 2 }
      ],
      selectedAudio: body.audioOrder ?? 0,
      playlistPath: '/hls/essai/index.m3u8',
      playlistUrl: `${url}/hls/essai/index.m3u8`
    }),
    '/api/hls/stop': () => ({ ok: true, stopped: true }),
    '/api/progress': () => ({ ok: true }),
    '/api/player': (body) => {
      needTv(body)
      const flip = (state) =>
        ({
          toggle: state === 'playing' ? 'paused' : 'playing',
          pause: 'paused',
          resume: 'playing',
          stop: 'idle'
        })[body.action] ?? state
      if (body.target === 'samsung') {
        // Comme le vrai PC : la réponse part avant que la TV n'ait obéi.
        const before = structuredClone(tv)
        tv.player.state = flip(tv.player.state)
        tv.player.active = tv.player.state !== 'idle'
        sse('tizen', tv)
        return { ok: true, target: 'samsung', tizen: before }
      }
      player = { ...player, state: flip(player.state) }
      sse('player', player)
      return { ok: true, target: 'pc', player }
    },
    '/api/nav': (body) => (
      needTv(body),
      { ok: true, target: body.target === 'samsung' ? 'samsung' : 'pc' }
    ),
    '/api/tv-search': (body) => {
      if (!body.query?.trim()) throw new HttpError(400, 'Requête vide.')
      needTv(body)
      return { ok: true, target: body.target === 'samsung' ? 'samsung' : 'pc' }
    },
    '/api/favorite': (body) => {
      const key = `${body.kind}:${body.sourceId || 'a'}:${body.id}`
      if (body.favorite) favorites.add(key)
      else favorites.delete(key)
      return { ok: true, favorite: body.favorite === true }
    },
    '/api/download': (body) => {
      if (body.kind === 'movie') queuedMovies.add(`${body.sourceId || 'a'}:${body.id}`)
      else if (body.kind === 'series') queuedEpisodes.add(body.id)
      else {
        const all = episodes(body.seasonNumber)
        const added = all.filter((e) => !e.local && !e.queued)
        if (seasonStops) {
          added.slice(0, 2).forEach((e) => queuedEpisodes.add(e.id))
          throw new HttpError(400, 'Le disque est plein.')
        }
        added.forEach((e) => queuedEpisodes.add(e.id))
        return { ok: true, added: added.length, skipped: all.length - added.length }
      }
      return { ok: true, id: 1 }
    },
    '/api/refresh': (body) => {
      refresh = {
        running: true,
        target: body.target,
        step: 'Films',
        summary: null,
        error: null,
        finishedAt: null
      }
      sse('refresh', refresh)
      return { ok: true, refresh }
    },
    '/api/feedback': (body) => {
      if ((body.message ?? '').trim().length < 5)
        throw new HttpError(400, 'Décris ton retour (5 caractères au moins).')
      return { ok: true }
    },
    '/api/power': (body) => {
      if (body.confirm !== true) throw new HttpError(400, 'Confirmation explicite requise.')
      return { ok: true }
    }
  }

  const fails = (path) =>
    failing === true ? path !== '/api/state' : Array.isArray(failing) && failing.includes(path)

  const send = (res, status, type, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', ...headers })
    res.end(body)
  }
  const html = (res, body) =>
    send(res, 200, 'text/html; charset=utf-8', body, {
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': PHONE_CSP
    })

  async function handle(req, res) {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost')
    if (pathname === '/' || pathname === '/zapp') return html(res, bundle.indexHtml)
    if (pathname.startsWith('/phone-assets/')) {
      const asset = bundle.assets.get(pathname.slice('/phone-assets/'.length))
      if (asset) return send(res, 200, asset.type, asset.body)
    }
    const extra = extras.get(pathname)
    if (extra?.type.startsWith('text/html')) return html(res, extra.body)
    if (extra) return send(res, 200, extra.type, extra.body)
    const art = POSTERS[/^\/fixture\/poster-(\d)\.svg$/.exec(pathname)?.[1]]
    if (art)
      return send(
        res,
        200,
        'image/svg+xml',
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 150">${art}</svg>`
      )
    if (pathname === '/manifest.webmanifest') {
      return send(
        res,
        200,
        'application/manifest+json',
        JSON.stringify({ name: 'Zapp', start_url: '/', display: 'standalone', icons: [] })
      )
    }
    if (pathname === '/apple-touch-icon.png' || pathname === '/favicon.ico')
      return send(res, 200, 'image/png', '')
    if (pathname === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store'
      })
      res.write('retry: 300\n\n')
      streams.add(res)
      res.on('close', () => streams.delete(res))
      for (const [event, data] of [
        ['player', player],
        ['refresh', refresh],
        ['tizen', tv]
      ]) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      }
      return
    }

    const json = (status, body) =>
      send(res, status, 'application/json; charset=utf-8', JSON.stringify(body), {
        'Cache-Control': 'no-store'
      })
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
    if (pathname.startsWith('/api/')) {
      calls.push({
        method: req.method,
        path: pathname,
        query: Object.fromEntries(searchParams),
        ...(searchParams.has('ch') ? { refs: searchParams.getAll('ch') } : {}),
        body
      })
    }
    const route = (req.method === 'POST' ? POST : GET)[pathname]
    if (!route) return json(404, { error: 'Route inconnue.' })
    if (fails(pathname)) return json(500, { error: 'Erreur interne.' })
    try {
      return json(
        pathname === '/api/refresh' ? 202 : 200,
        route(req.method === 'POST' ? body : searchParams)
      )
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.message })
      throw e
    }
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error('phoneFixture :', e)
      if (!res.headersSent) send(res, 500, 'text/plain', String(e))
    })
  })
  let port = 0
  const listen = () => new Promise((done) => server.listen(port, '127.0.0.1', done))
  const stop = () => {
    const closed = new Promise((done) => server.close(done))
    server.closeAllConnections()
    return closed
  }
  await listen()
  port = server.address().port
  const url = `http://127.0.0.1:${port}`

  return {
    url,
    calls,
    /** Fichiers servis en plus : chemin → `{ body, type }`. */
    extras,
    /** Le catalogue gagne `count` films, en tête des « Récents ». */
    addMovies(count) {
      movies.unshift(
        ...Array.from({ length: count }, (_, i) => movie(900 + i, 'a', `Nouveauté ${i + 1}`, 1))
      )
    },
    /** Envoie un événement du direct : `player`, `tizen` ou `refresh`. */
    sse,
    /** Le PC disparaît, puis revient à la même adresse. */
    pause: stop,
    resume: listen,
    close: stop
  }
}
