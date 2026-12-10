import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'tv2026-sources-'))
// Reversible fake of safeStorage: enough to check nothing is stored in clear.
const enc = (s: string): Buffer => Buffer.from(`ENC(${Buffer.from(s).toString('hex')})`)
const dec = (b: Buffer): string => {
  const m = /^ENC\(([0-9a-f]*)\)$/.exec(b.toString())
  if (!m) throw new Error('bad blob')
  return Buffer.from(m[1]!, 'hex').toString()
}
vi.mock('electron', () => ({
  app: { getPath: () => dir, isPackaged: true, getAppPath: () => dir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => enc(s),
    decryptString: (b: Buffer) => dec(b)
  }
}))

const store = await import('../../src/main/store')
const registry = await import('../../src/main/secrets/sourceRegistry')
const credentials = await import('../../src/main/secrets/credentials')
const m3uConfig = await import('../../src/main/secrets/m3uConfig')
const manager = await import('../../src/main/sources/sourceManager')
const sourceWork = await import('../../src/main/sources/sourceWork')

const { favoritesRepo, libraryRepo, settingsRepo } = store

function favoriteIds(): number[] {
  return favoritesRepo.listFavorites('movie').map((f) => f.itemId)
}

/** A single-source install as shipped before multiple sources existed. */
function seedLegacyInstall(): void {
  store.openSourceDatabase('tv2026.db', null)
  const db = store.getDb()
  db.prepare(`INSERT INTO settings (key, value) VALUES ('sourceType', '"xtream"')`).run()
  db.prepare(`INSERT INTO settings (key, value) VALUES ('downloadDir', '"/films"')`).run()
  favoritesRepo.addFavorite({ kind: 'movie', itemId: 42, name: 'Le film' })
  db.prepare(
    `INSERT INTO library_items (kind, source, stream_id, title, file_path, added_at)
     VALUES ('movie', 'download', 42, 'Le film', '/films/le-film.mkv', 1)`
  ).run()
  db.prepare(`INSERT INTO library_meta (key, value) VALUES ('backfill', '1')`).run()
  store.closeDatabase()
  writeFileSync(
    join(dir, 'credentials.json'),
    JSON.stringify({
      baseUrl: 'http://panel.example:8080',
      username: 'alice',
      passwordEnc: enc('secret-pw').toString('base64')
    })
  )
  writeFileSync(
    join(dir, 'm3u.json'),
    JSON.stringify({
      inputKind: 'url',
      locationEnc: enc('https://cdn.example/list.m3u?token=abcdef').toString('base64'),
      displayLocation: 'https://cdn.example/list.m3u?…',
      epgUrlEnc: null,
      displayEpgUrl: null
    })
  )
}

interface Calls {
  quiesce: number
  resume: { catalogStale: boolean }[]
  emitted: number
  connectionChanged: number
}

function attachHooks(busy: () => 'download' | 'playback' | null): Calls {
  const calls: Calls = { quiesce: 0, resume: [], emitted: 0, connectionChanged: 0 }
  manager.attachSourceHooks({
    busyHolder: busy,
    quiesce: async () => {
      calls.quiesce++
    },
    resume: (o) => {
      calls.resume.push(o)
    },
    connectionChanged: () => {
      calls.connectionChanged++
    },
    emitChanged: () => {
      calls.emitted++
    }
  })
  return calls
}

describe('IPTV sources', () => {
  let xtreamId = ''
  let m3uId = ''

  beforeAll(() => {
    seedLegacyInstall()
    registry.__resetRegistryCache()
    manager.initSources()
    const list = registry.listSources()
    xtreamId = list.find((s) => s.type === 'xtream')!.id
    m3uId = list.find((s) => s.type === 'm3u')!.id
  })
  afterAll(() => {
    store.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  })

  describe('migration from the single-source layout', () => {
    it('creates one source per legacy configuration, the former active one first', () => {
      const state = manager.getSourcesState()
      expect(state.sources.map((s) => [s.type, s.name])).toEqual([
        ['xtream', 'panel.example'],
        ['m3u', 'cdn.example']
      ])
      expect(state.activeId).toBe(xtreamId)
      expect(registry.getSource(xtreamId)!.dbFile).toBe('tv2026.db')
      expect(registry.getSource(m3uId)!.dbFile).toBe(join('sources', `${m3uId}.db`))
    })

    it('moves the encrypted secrets without leaving them in clear, and drops the legacy files', () => {
      expect(existsSync(join(dir, 'credentials.json'))).toBe(false)
      expect(existsSync(join(dir, 'm3u.json'))).toBe(false)
      const raw = readFileSync(join(dir, 'sources.json'), 'utf-8')
      expect(raw).not.toContain('secret-pw')
      expect(raw).not.toContain('abcdef')
      expect(credentials.getCredentials()).toEqual({
        baseUrl: 'http://panel.example:8080',
        username: 'alice',
        password: 'secret-pw'
      })
    })

    it('keeps the catalogue data in place and moves settings + library to app.db', () => {
      expect(store.getActiveSourceId()).toBe(xtreamId)
      expect(favoriteIds()).toEqual([42])
      expect(settingsRepo.getSettings().downloadDir).toBe('/films')
      const [item] = libraryRepo.listLibraryItems()
      expect(item?.streamId).toBe(42)
      expect(libraryRepo.getLibraryFlag('backfill')).toBe('1')
    })

    it('is idempotent on the next launch', () => {
      store.closeDatabase()
      registry.__resetRegistryCache()
      manager.initSources()
      expect(registry.listSources()).toHaveLength(2)
      expect(store.getActiveSourceId()).toBe(xtreamId)
      expect(favoriteIds()).toEqual([42])
    })
  })

  describe('switching', () => {
    it('does nothing while the connection is busy unless forced', async () => {
      const calls = attachHooks(() => 'download')
      const res = await manager.activateSource(m3uId)
      expect(res).toMatchObject({ switched: false, busy: 'download' })
      expect(calls.quiesce).toBe(0)
      expect(store.getActiveSourceId()).toBe(xtreamId)

      const forced = await manager.activateSource(m3uId, true)
      expect(forced.switched).toBe(true)
      expect(calls.quiesce).toBe(1)
      expect(calls.resume).toEqual([{ catalogStale: false }])
      expect(calls.emitted).toBe(1)
    })

    it('isolates provider data per source and follows the active credentials', () => {
      expect(store.getActiveSourceId()).toBe(m3uId)
      expect(registry.getActiveId()).toBe(m3uId)
      expect(favoriteIds()).toEqual([])
      favoritesRepo.addFavorite({ kind: 'movie', itemId: 7, name: 'Autre film' })
      expect(credentials.getCredentials()).toBeNull()
      expect(m3uConfig.getM3uConfig()?.location).toBe('https://cdn.example/list.m3u?token=abcdef')
      expect(credentials.getCredentialsStatus()).toMatchObject({
        sourceType: 'm3u',
        hasCredentials: true
      })
      expect(settingsRepo.getSettings().sourceType).toBe('m3u')
    })

    it('keeps library files listed but hides ids that belong to another source', () => {
      const items = libraryRepo.listLibraryItems()
      expect(items).toHaveLength(1)
      expect(items[0]!.streamId).toBeNull()
      expect(libraryRepo.findLibraryItemByStream(42, 'movie')).toBeNull()
    })

    it('finds each source data again when switching back', async () => {
      attachHooks(() => null)
      const res = await manager.activateSource(xtreamId)
      expect(res.switched).toBe(true)
      expect(favoriteIds()).toEqual([42])
      expect(libraryRepo.findLibraryItemByStream(42, 'movie')?.filePath).toBe('/films/le-film.mkv')
    })

    it('refuses to switch while a catalogue refresh writes into the current database', async () => {
      attachHooks(() => null)
      let release!: () => void
      const work = sourceWork.trackSourceWork(() => new Promise<void>((r) => (release = r)))
      await expect(manager.activateSource(m3uId)).rejects.toThrow(/Mise à jour du catalogue/)
      release()
      await work
      expect(store.getActiveSourceId()).toBe(xtreamId)
    })
  })

  describe('add / edit / delete', () => {
    it('adds a named source with a dedicated database and encrypted password', async () => {
      const calls = attachHooks(() => null)
      const state = await manager.addSource({
        name: '  Salon  ',
        type: 'xtream',
        xtream: { baseUrl: 'http://other.example/', username: 'bob', password: 'pw2' }
      })
      const added = state.sources.find((s) => s.name === 'Salon')!
      expect(added.displayLocation).toBe('http://other.example')
      expect(state.activeId).toBe(xtreamId) // not the first one: stays inactive
      expect(registry.getSource(added.id)!.dbFile).toBe(join('sources', `${added.id}.db`))
      expect(readFileSync(join(dir, 'sources.json'), 'utf-8')).not.toContain('pw2')
      expect(calls.quiesce).toBe(0)
    })

    it('renames and keeps the stored password when none is retyped', () => {
      const calls = attachHooks(() => null)
      manager.updateSource({
        id: xtreamId,
        name: 'Maison',
        xtream: { baseUrl: 'http://panel.example:8080', username: 'alice' }
      })
      expect(registry.getSource(xtreamId)!.name).toBe('Maison')
      expect(credentials.getCredentials()?.password).toBe('secret-pw')
      expect(calls.connectionChanged).toBe(0)
      manager.updateSource({
        id: xtreamId,
        xtream: { baseUrl: 'http://panel.example:8080', username: 'alice', password: 'new-pw' }
      })
      expect(credentials.getCredentials()?.password).toBe('new-pw')
      expect(calls.connectionChanged).toBe(1)
    })

    it('refuses an empty name and a connection of the wrong type', () => {
      expect(() => manager.updateSource({ id: xtreamId, name: '   ' })).toThrow()
      expect(() =>
        manager.updateSource({ id: xtreamId, m3u: { inputKind: 'url', location: 'http://x' } })
      ).toThrow()
    })

    it('deletes an inactive source with its database file', async () => {
      attachHooks(() => null)
      const file = join(dir, registry.getSource(m3uId)!.dbFile)
      expect(existsSync(file)).toBe(true)
      await manager.removeSource(m3uId)
      expect(registry.getSource(m3uId)).toBeNull()
      expect(existsSync(file)).toBe(false)
    })

    it('refuses to delete the active source while others exist', async () => {
      await expect(manager.removeSource(xtreamId)).rejects.toThrow(/Activez une autre source/)
    })

    it('deleting the last source goes back to an empty placeholder database', async () => {
      const calls = attachHooks(() => null)
      const other = registry.listSources().find((s) => s.id !== xtreamId)!
      await manager.removeSource(other.id)
      await manager.removeSource(xtreamId)
      expect(registry.listSources()).toHaveLength(0)
      expect(store.getActiveSourceId()).toBeNull()
      expect(favoriteIds()).toEqual([])
      expect(calls.resume.at(-1)).toEqual({ catalogStale: true })
      // Files on disk stay in the Bibliothèque.
      expect(libraryRepo.listLibraryItems()).toHaveLength(1)
    })

    it('the next source added becomes active and adopts the placeholder database', async () => {
      attachHooks(() => null)
      const state = await manager.addSource({
        type: 'm3u',
        m3u: { inputKind: 'file', location: '/playlists/maison.m3u' }
      })
      expect(state.sources).toHaveLength(1)
      expect(state.sources[0]!.name).toBe('maison')
      expect(state.activeId).toBe(state.sources[0]!.id)
      expect(registry.getSource(state.activeId!)!.dbFile).toBe('tv2026.db')
      expect(store.getActiveSourceId()).toBe(state.activeId)
    })
  })
})
