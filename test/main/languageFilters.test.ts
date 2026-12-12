import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import Database from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { MediaTracks } from '../../src/shared/languages'

const dir = mkdtempSync(join(tmpdir(), 'tv2026-lang-'))
vi.mock('electron', () => ({ app: { getPath: () => dir } }))

const { initDatabase, closeDatabase, getDb } = await import('../../src/main/store/db')
const { MIGRATIONS } = await import('../../src/main/store/schema')
const { backfillLanguageTags } = await import('../../src/main/store/langBackfill')
const catalogRepo = await import('../../src/main/store/catalogRepo')
const seriesRepo = await import('../../src/main/store/seriesRepo')
const libraryRepo = await import('../../src/main/store/libraryRepo')
const { langClause } = await import('../../src/main/store/langFilter')

const track = (lang: string | null, forced = false): MediaTracks['audio'][number] => ({
  lang,
  codec: 'aac',
  title: null,
  forced,
  default: false
})

function movie(streamId: number, name: string, categoryId: string) {
  return {
    streamId,
    name,
    streamIcon: null,
    rating: null,
    containerExtension: 'mkv',
    categoryId,
    year: 2024,
    addedAt: streamId
  }
}

/** The database as left by the previous version (schema 13, #106), with movies in it. */
function seedLegacyDb(): void {
  const conn = new Database(join(dir, 'tv2026.db'))
  conn.pragma('foreign_keys = OFF') // as migrate() does while rebuilding tables
  for (const m of MIGRATIONS.filter((x) => x.version <= 13)) conn.exec(m.up)
  conn.pragma('user_version = 13')
  conn
    .prepare(
      `INSERT INTO vod_categories (category_id, category_name, parent_id, updated_at)
       VALUES ('vost', 'FILMS VOSTFR', 0, 0), ('fr', 'FR - FILMS', 0, 0)`
    )
    .run()
  const ins = conn.prepare(
    `INSERT INTO vod_streams (stream_id, name, container_extension, category_id, updated_at)
     VALUES (?, ?, 'mkv', ?, 0)`
  )
  ins.run(1, 'Parasite', 'vost')
  ins.run(2, 'FR - Dune', 'fr')
  ins.run(3, 'Dune MULTI', 'fr')
  ins.run(4, 'Oppenheimer', null)
  conn
    .prepare(
      `INSERT INTO series_categories (category_id, category_name, parent_id, updated_at)
       VALUES ('s', 'SÉRIES VOSTFR', 0, 0)`
    )
    .run()
  conn
    .prepare(
      `INSERT INTO series (series_id, name, category_id, updated_at) VALUES (10, 'Shogun', 's', 0)`
    )
    .run()
  conn.close()
}

describe('language tags: migration + backfill', () => {
  it('migrates a v13 database and tags its rows without a re-import', () => {
    seedLegacyDb()
    initDatabase()
    const db = getDb()
    expect(db.pragma('user_version', { simple: true })).toBe(
      MIGRATIONS[MIGRATIONS.length - 1]!.version
    )
    const rows = db
      .prepare(
        'SELECT stream_id, lang_audio, lang_subfr, lang_v FROM vod_streams ORDER BY stream_id'
      )
      .all()
    expect(rows).toEqual([
      { stream_id: 1, lang_audio: 'vo', lang_subfr: 1, lang_v: 1 },
      { stream_id: 2, lang_audio: 'fr', lang_subfr: 0, lang_v: 1 },
      { stream_id: 3, lang_audio: 'multi', lang_subfr: 0, lang_v: 1 },
      { stream_id: 4, lang_audio: null, lang_subfr: 0, lang_v: 1 }
    ])
    expect(seriesRepo.getSeries(10)).toMatchObject({ langAudio: 'vo', subFr: true })
    // Indexed for the filter.
    const idx = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE '%lang%'`)
      .all()
    expect(idx.map((r) => (r as { name: string }).name).sort()).toEqual([
      'idx_series_lang',
      'idx_vod_streams_lang'
    ])
  })

  it('parses again only rows of an older rule version', () => {
    const db = getDb()
    db.prepare(`UPDATE vod_streams SET lang_audio = 'fr', lang_v = 1 WHERE stream_id = 4`).run()
    db.prepare(`UPDATE vod_streams SET lang_audio = NULL, lang_v = 0 WHERE stream_id = 1`).run()
    backfillLanguageTags(db)
    const get = (id: number): unknown =>
      getDb().prepare('SELECT lang_audio FROM vod_streams WHERE stream_id = ?').pluck().get(id)
    expect(get(1)).toBe('vo') // re-parsed
    expect(get(4)).toBe('fr') // current version: left alone
  })

  it('keeps the languages read from the file across backfill and re-import', () => {
    const db = getDb()
    db.prepare(
      `UPDATE vod_streams SET lang_audio = 'multi', lang_probed = 1, lang_v = 0 WHERE stream_id = 1`
    ).run()
    backfillLanguageTags(db)
    catalogRepo.upsertStreams([movie(1, 'Parasite', 'vost')])
    expect(catalogRepo.getStream(1)).toMatchObject({ langAudio: 'multi', langProbed: true })
  })
})

describe('catalogue language filters', () => {
  beforeAll(() => {
    catalogRepo.clearAll()
    seriesRepo.clearAll()
    catalogRepo.upsertCategories([
      { categoryId: 'a', categoryName: 'FR - FILMS', parentId: 0 },
      { categoryId: 'b', categoryName: 'FILMS VOSTFR', parentId: 0 }
    ])
    const names = [
      'FR - Dune', // fr (prefix)
      'FR - Parasite VOSTFR', // vo + subs
      'Gladiator II MULTI', // multi
      'Oppenheimer VO', // vo
      'Le Comte de Monte-Cristo VFF', // fr
      'Sans tag' // category a → fr
    ]
    catalogRepo.upsertStreams(names.map((n, i) => movie(i + 1, n, 'a')))
    // Unknown language: category without tag.
    catalogRepo.upsertCategories([{ categoryId: 'c', categoryName: 'Action', parentId: 0 }])
    catalogRepo.upsertStreams([movie(7, 'Inconnu', 'c'), movie(8, 'Shogun', 'b')])
  })

  const ids = (req: Parameters<typeof catalogRepo.listStreams>[0]): number[] =>
    catalogRepo
      .listStreams({ sortBy: 'addedAt', sortDir: 'asc', ...req })
      .items.map((s) => s.streamId)

  it('tags rows on import (name first, then category)', () => {
    const s = catalogRepo.getStream(8)!
    expect(s).toMatchObject({ langAudio: 'vo', subFr: true, langProbed: false })
    expect(catalogRepo.getStream(7)).toMatchObject({ langAudio: null, subFr: false })
  })

  it('« Toutes » keeps every item, untagged ones included', () => {
    expect(ids({ page: 1, pageSize: 50 })).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(ids({ page: 1, pageSize: 50, lang: { audio: null, subFr: false } })).toHaveLength(8)
  })

  it('VF / VO include MULTI, Multi is exact, Sous-titres FR combines', () => {
    expect(ids({ page: 1, pageSize: 50, lang: { audio: 'fr' } })).toEqual([1, 3, 5, 6])
    expect(ids({ page: 1, pageSize: 50, lang: { audio: 'vo' } })).toEqual([2, 3, 4, 8])
    expect(ids({ page: 1, pageSize: 50, lang: { audio: 'multi' } })).toEqual([3])
    expect(ids({ page: 1, pageSize: 50, lang: { subFr: true } })).toEqual([2, 8])
    expect(ids({ page: 1, pageSize: 50, lang: { audio: 'vo', subFr: true } })).toEqual([2, 8])
    expect(ids({ page: 1, pageSize: 50, categoryId: 'b', lang: { audio: 'vo' } })).toEqual([8])
  })

  it('keeps pagination and totals right under a filter', () => {
    const p1 = catalogRepo.listStreams({
      page: 1,
      pageSize: 2,
      sortBy: 'addedAt',
      sortDir: 'asc',
      lang: { audio: 'vo' }
    })
    const p2 = catalogRepo.listStreams({
      page: 2,
      pageSize: 2,
      sortBy: 'addedAt',
      sortDir: 'asc',
      lang: { audio: 'vo' }
    })
    expect(p1.total).toBe(4)
    expect(p1.items.map((s) => s.streamId)).toEqual([2, 3])
    expect(p2.items.map((s) => s.streamId)).toEqual([4, 8])
  })

  it('filters the search too', () => {
    const r = catalogRepo.searchStreams({
      query: 'dune',
      page: 1,
      pageSize: 10,
      lang: { audio: 'vo' }
    })
    expect(r.total).toBe(0)
    const all = catalogRepo.searchStreams({
      query: 'dune',
      page: 1,
      pageSize: 10,
      lang: { audio: 'fr' }
    })
    expect(all.items.map((s) => s.streamId)).toEqual([1])
  })

  it('probe data takes precedence over the tags (badge and filter)', () => {
    catalogRepo.saveFileCheck(1, { sizeBytes: 1e9, durationSecs: 6000, checkedAt: 1 })
    catalogRepo.saveFileTracks(1, { audio: [track('fr'), track('en')], subtitles: [track('fr')] })
    expect(catalogRepo.getStream(1)).toMatchObject({
      langAudio: 'multi',
      subFr: true,
      langProbed: true
    })
    expect(catalogRepo.getFileCheck(1)?.tracks?.audio).toHaveLength(2)
    expect(ids({ page: 1, pageSize: 50, lang: { audio: 'multi' } })).toEqual([1, 3])
    expect(ids({ page: 1, pageSize: 50, lang: { subFr: true } })).toEqual([1, 2, 8])
    // No subtitle track: the VOSTFR tag stays (subtitles may be burnt in).
    catalogRepo.saveFileCheck(8, { sizeBytes: 1e9, durationSecs: 6000, checkedAt: 1 })
    catalogRepo.saveFileTracks(8, { audio: [track('ja')], subtitles: [] })
    expect(catalogRepo.getStream(8)).toMatchObject({ langAudio: 'vo', subFr: true })
    // Only undetermined audio: the tag stays.
    catalogRepo.saveFileCheck(6, { sizeBytes: 1e9, durationSecs: 6000, checkedAt: 1 })
    catalogRepo.saveFileTracks(6, { audio: [track(null)], subtitles: [track('en')] })
    expect(catalogRepo.getStream(6)).toMatchObject({ langAudio: 'fr', subFr: false })
  })

  it('filters series by their tags', () => {
    seriesRepo.upsertCategories([{ categoryId: 's', categoryName: 'SÉRIES VOSTFR', parentId: 0 }])
    seriesRepo.upsertSeries(
      ['Shogun', 'The Bear VF', 'Dark MULTI'].map((name, i) => ({
        seriesId: i + 1,
        name,
        cover: null,
        rating: null,
        categoryId: 's',
        year: null,
        lastModified: i,
        plot: null,
        genre: null
      }))
    )
    const list = (lang: Parameters<typeof seriesRepo.listSeries>[0]['lang']): number[] =>
      seriesRepo
        .listSeries({ page: 1, pageSize: 10, sortBy: 'lastModified', sortDir: 'asc', lang })
        .items.map((s) => s.seriesId)
    expect(list(null)).toEqual([1, 2, 3])
    expect(list({ audio: 'fr' })).toEqual([2, 3])
    expect(list({ subFr: true })).toEqual([1])
    expect(
      seriesRepo.searchSeries({ query: 'dark', page: 1, pageSize: 5, lang: { audio: 'multi' } })
        .total
    ).toBe(1)
  })

  it('builds no clause for « Toutes »', () => {
    expect(langClause(null, 'a', 's')).toEqual({ sql: '', params: [] })
    expect(langClause({ audio: 'fr', subFr: true }, 'a', 's')).toEqual({
      sql: 'a IN (?, ?) AND s = 1',
      params: ['fr', 'multi']
    })
  })
})

describe('Bibliothèque tracks', () => {
  it('migrated library_items has the probe columns', () => {
    const app = getDb()
    const cols = (app.prepare('PRAGMA table_info(library_items)').all() as { name: string }[]).map(
      (c) => c.name
    )
    expect(cols).toEqual(
      expect.arrayContaining([
        'tracks_json',
        'probe_audio',
        'probe_subfr',
        'probed_at',
        'probe_attempts'
      ])
    )
  })

  it('stores tracks, prefers them over the file-name tags and lists what is left to read', () => {
    const base = {
      kind: 'movie' as const,
      source: 'scan' as const,
      streamId: null,
      seriesId: null,
      seriesName: null,
      season: null,
      episode: null,
      image: null,
      containerExtension: 'mkv'
    }
    const a = libraryRepo.upsertLibraryItem({
      ...base,
      title: 'Dune',
      filePath: '/films/Dune.2021.VOSTFR.mkv',
      sizeBytes: 10
    })
    const b = libraryRepo.upsertLibraryItem({
      ...base,
      title: 'Inconnu',
      filePath: '/films/inconnu.mkv',
      sizeBytes: 20
    })
    expect(a).toMatchObject({ langAudio: 'vo', subFr: true, tracks: null })
    expect(b).toMatchObject({ langAudio: null, subFr: false })
    expect(libraryRepo.listItemsToProbe(3).map((r) => r.id)).toEqual([b.id, a.id])

    libraryRepo.saveLibraryTracks(a.id, { audio: [track('fr'), track('en')], subtitles: [] })
    expect(libraryRepo.getLibraryItem(a.id)).toMatchObject({ langAudio: 'multi', subFr: true })
    libraryRepo.markLibraryProbeFailed(b.id)
    libraryRepo.markLibraryProbeFailed(b.id)
    libraryRepo.markLibraryProbeFailed(b.id)
    expect(libraryRepo.listItemsToProbe(3)).toEqual([])

    // Same file, same size: tracks kept. Another size (re-download): read again.
    libraryRepo.upsertLibraryItem({
      ...base,
      title: 'Dune',
      filePath: '/films/Dune.2021.VOSTFR.mkv',
      sizeBytes: 10
    })
    expect(libraryRepo.listItemsToProbe(3)).toEqual([])
    libraryRepo.upsertLibraryItem({
      ...base,
      title: 'Inconnu',
      filePath: '/films/inconnu.mkv',
      sizeBytes: 21
    })
    expect(libraryRepo.listItemsToProbe(3).map((r) => r.id)).toEqual([b.id])
  })
})

afterAll(() => {
  closeDatabase()
  rmSync(dir, { recursive: true, force: true })
})
