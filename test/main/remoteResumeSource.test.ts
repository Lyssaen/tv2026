import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlayerStatus, ResumeItem, SeriesInfo, WatchProgress } from '@shared/index'
import { deriveSessionValue } from '@main/remoteServer/auth'
import { RemoteServer, type RemoteServerDeps } from '@main/remoteServer/RemoteServer'

const IDLE_PLAYER: PlayerStatus = {
  state: 'idle',
  positionSecs: 0,
  durationSecs: null,
  volume: 80,
  muted: false,
  fullscreen: false,
  source: null,
  title: null,
  recording: false
}

const servers: RemoteServer[] = []

function progress(over: Partial<WatchProgress>): WatchProgress {
  return {
    kind: 'movie',
    itemId: 1,
    positionSecs: 120,
    durationSecs: 3600,
    watched: false,
    updatedAt: 1,
    name: 'Titre',
    image: null,
    containerExtension: 'mkv',
    seriesId: null,
    ...over
  }
}

/** Série 3 : les épisodes de la source « a » sont 10x, ceux de la source « b » 30x. */
function seriesInfo(sourceId: string): SeriesInfo {
  const base = sourceId === 'b' ? 300 : 100
  return {
    sourceId,
    seriesId: 3,
    name: `Série ${sourceId}`,
    plot: null,
    cast: null,
    director: null,
    genre: null,
    year: null,
    rating: null,
    cover: null,
    backdropUrls: [],
    trailer: null,
    seasons: [
      {
        seasonNumber: 1,
        name: null,
        episodes: [1, 2].map((n) => ({
          episodeId: base + n,
          title: `E${n}`,
          season: 1,
          episodeNum: n,
          containerExtension: 'mkv',
          durationSecs: 1500,
          plot: null,
          rating: null,
          image: null
        }))
      }
    ]
  }
}

function makeDeps(overrides: Partial<RemoteServerDeps> = {}): RemoteServerDeps {
  return {
    platform: 'win32',
    emit: vi.fn() as unknown as RemoteServerDeps['emit'],
    getForbiddenUrlTokens: () => [],
    log: vi.fn(),
    listConnections: () => [
      { id: 'a', name: 'Principale', isMaster: true, includeInMix: true, maxConnections: 1 },
      { id: 'b', name: 'Seconde', isMaster: false, includeInMix: true, maxConnections: 1 }
    ],
    getMasterConnectionId: () => 'a',
    listLibrary: () => [],
    getLibraryItem: () => null,
    findLibraryByStream: () => null,
    resolveLibraryFile: async () => null,
    getCompletedDownloadPath: () => null,
    listCompletedMovieIds: () => [],
    listVodCategories: () => [],
    listVodStreams: () => ({ total: 0, page: 1, pageSize: 30, items: [] }),
    searchVodStreams: () => ({ total: 0, page: 1, pageSize: 20, items: [] }),
    getVodStream: () => null,
    getVodInfo: async () => null,
    catalogCounts: () => ({ categories: 0, streams: 0 }),
    listSeriesCategories: () => [],
    listSeries: () => ({ total: 0, page: 1, pageSize: 30, items: [] }),
    searchSeries: () => ({ total: 0, page: 1, pageSize: 20, items: [] }),
    getSeries: () => null,
    getSeriesInfo: async (_id, sourceId) => seriesInfo(sourceId ?? 'a'),
    getCachedSeriesInfo: (_id, sourceId) => seriesInfo(sourceId ?? 'a'),
    seriesCounts: () => ({ categories: 0, series: 0 }),
    listLiveCategories: () => [],
    listLiveChannels: () => ({ total: 0, page: 1, pageSize: 30, items: [] }),
    searchLiveChannels: () => ({ total: 0, page: 1, pageSize: 20, items: [] }),
    getLiveChannel: () => null,
    liveCounts: () => ({ categories: 0, channels: 0 }),
    refreshMovies: async () => ({ categories: 0, streams: 0 }),
    refreshSeries: async () => ({ categories: 0, series: 0 }),
    refreshLive: async () => ({ categories: 0, channels: 0 }),
    listFavorites: () => [],
    addFavorite: vi.fn(),
    removeFavorite: vi.fn(),
    listProgress: () => [],
    getProgress: () => null,
    enqueueDownload: vi.fn(async () => ({ ok: false as const, message: 'unused' })),
    player: {
      getStatus: () => IDLE_PLAYER,
      pause: async () => IDLE_PLAYER,
      resume: async () => IDLE_PLAYER,
      stopFromUser: async () => IDLE_PLAYER,
      seek: async () => IDLE_PLAYER,
      setVolume: async () => IDLE_PLAYER,
      setFullscreen: async () => IDLE_PLAYER,
      cycleAudio: async () => IDLE_PLAYER,
      cycleSubtitle: async () => IDLE_PLAYER,
      relayKey: async () => undefined
    },
    runPowerAction: () => ({ ok: true }),
    ...overrides
  }
}

async function start(overrides?: Partial<RemoteServerDeps>): Promise<{
  resume: () => Promise<ResumeItem[]>
  post: (path: string, body: unknown) => Promise<Response>
  tvOnline: () => Promise<void>
}> {
  const srv = new RemoteServer(null, '127.0.0.1')
  servers.push(srv)
  srv.attach(makeDeps(overrides))
  const st = await srv.configure({ enabled: true, port: 0 })
  const paired = await fetch(st.pairUrl!, { redirect: 'manual' })
  const Cookie = paired.headers.get('set-cookie')!.split(';')[0]!
  const token = new URL(st.pairUrl!).searchParams.get('t')!
  return {
    tvOnline: async () => {
      const r = await fetch(`${st.baseUrl}/api/tizen/poll`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${deriveSessionValue(token)}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ waitMs: 0 })
      })
      expect(r.status).toBe(200)
    },
    resume: async () => {
      const r = await fetch(`${st.baseUrl}/api/resume`, { headers: { Cookie } })
      expect(r.status).toBe(200)
      return ((await r.json()) as { items: ResumeItem[] }).items
    },
    post: (path, body) =>
      fetch(`${st.baseUrl}${path}`, {
        method: 'POST',
        headers: { Cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
  }
}

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop()
})

describe('/api/resume : source des reprises', () => {
  it('indique la source de chaque reprise', async () => {
    const api = await start({
      listProgress: () => [
        progress({ itemId: 7, sourceId: 'a' }),
        progress({ itemId: 7, sourceId: 'b' })
      ]
    })
    const items = await api.resume()
    expect(items.map((i) => [i.id, i.sourceId, i.sourceName])).toEqual([
      [7, 'a', undefined],
      [7, 'b', 'Seconde']
    ])
  })

  it('donne la source principale à une reprise qui n’en a pas', async () => {
    const api = await start({ listProgress: () => [progress({ itemId: 7 })] })
    expect((await api.resume())[0]?.sourceId).toBe('a')
  })

  it('cherche le fichier téléchargé dans la source du titre', async () => {
    const getCompletedDownloadPath = vi.fn((_id: number, _kind: string, sourceId?: string) =>
      sourceId === 'b' ? '/dl/b.mkv' : null
    )
    const api = await start({
      getCompletedDownloadPath,
      // Les deux sources ont un film 7 : seul celui de « b » est téléchargé.
      listCompletedMovieIds: () => [7],
      listProgress: () => [
        progress({ itemId: 7, sourceId: 'a' }),
        progress({ itemId: 7, sourceId: 'b' }),
        progress({ kind: 'series', itemId: 301, seriesId: 3, sourceId: 'b' })
      ]
    })
    expect((await api.resume()).map((i) => i.local)).toEqual([false, true, true])
    expect(getCompletedDownloadPath).toHaveBeenCalledWith(301, 'series', 'b')
  })

  it('cherche l’épisode suivant dans la source de l’épisode vu', async () => {
    const getCachedSeriesInfo = vi.fn((_id: number, sourceId?: string) =>
      seriesInfo(sourceId ?? 'a')
    )
    const getCompletedDownloadPath = vi.fn(() => null)
    const api = await start({
      getCachedSeriesInfo,
      getCompletedDownloadPath,
      listProgress: () => [
        progress({ kind: 'series', itemId: 301, seriesId: 3, sourceId: 'b', watched: true })
      ]
    })
    const items = await api.resume()
    expect(getCachedSeriesInfo).toHaveBeenCalledWith(3, 'b')
    expect(getCompletedDownloadPath).toHaveBeenCalledWith(302, 'series', 'b')
    expect(items[0]).toMatchObject({
      id: 302,
      seriesId: 3,
      sourceId: 'b',
      sourceName: 'Seconde',
      nextUp: true
    })
  })

  it('garde deux « à suivre » quand deux sources ont la même série 3', async () => {
    const api = await start({
      listProgress: () => [
        progress({ kind: 'series', itemId: 101, seriesId: 3, sourceId: 'a', watched: true }),
        progress({ kind: 'series', itemId: 301, seriesId: 3, sourceId: 'b', watched: true })
      ]
    })
    expect((await api.resume()).map((i) => [i.id, i.sourceId])).toEqual([
      [102, 'a'],
      [302, 'b']
    ])
  })

  it('ne masque pas un « à suivre » à cause d’une autre source', async () => {
    const api = await start({
      getCachedSeriesInfo: () => seriesInfo('a'),
      listProgress: () => [
        // « b » : série 3 en cours, et épisode 102 vu dans « b ».
        progress({ kind: 'series', itemId: 101, seriesId: 3, sourceId: 'b' }),
        progress({ kind: 'series', itemId: 102, seriesId: 3, sourceId: 'b', watched: true }),
        progress({ kind: 'series', itemId: 101, seriesId: 3, sourceId: 'a', watched: true })
      ]
    })
    expect((await api.resume()).map((i) => [i.id, i.sourceId, i.nextUp])).toEqual([
      [101, 'b', undefined],
      [102, 'a', true]
    ])
  })
})

describe('messages au téléphone', () => {
  const bodies: Record<string, unknown> = {
    '/api/play': { target: 'samsung', type: 'movie', id: 1 },
    '/api/player': { target: 'samsung', action: 'toggle' },
    '/api/nav': { target: 'samsung', action: 'ok' },
    '/api/tv-search': { target: 'samsung', query: 'dune' }
  }

  it.each(Object.keys(bodies))('%s : TV hors ligne', async (path) => {
    const api = await start()
    const r = await api.post(path, bodies[path])
    expect(r.status).toBe(409)
    expect(((await r.json()) as { error: string }).error).toBe(
      'La TV est hors ligne. Ouvre Zapp sur la TV, puis réessaie.'
    )
  })

  it('refuse une action que la TV ne sait pas faire', async () => {
    const api = await start()
    await api.tvOnline()
    const r = await api.post('/api/player', { target: 'samsung', action: 'volume' })
    expect(r.status).toBe(400)
    expect(((await r.json()) as { error: string }).error).toBe(
      'Cette action n’est pas disponible sur la TV.'
    )
  })

  it('tutoie quand la connexion IPTV est déjà prise', async () => {
    const api = await start({
      getLiveChannel: () => ({
        streamId: 1,
        name: 'Chaîne',
        icon: null,
        number: 1,
        epgChannelId: null,
        categoryId: '1',
        hasArchive: false
      }),
      resolveMediaStream: () => ({ url: 'http://iptv.test/1.ts' }),
      player: {
        ...makeDeps().player,
        getStatus: () => ({ ...IDLE_PLAYER, state: 'playing', source: 'stream' })
      }
    })
    const r = await api.post('/api/media-link', { type: 'live', id: 1 })
    expect(r.status).toBe(409)
    expect(((await r.json()) as { error: string }).error).toBe(
      'La TV utilise déjà la connexion IPTV. Arrête la lecture sur la TV, ou télécharge la vidéo pour regarder à deux en même temps.'
    )
  })
})
