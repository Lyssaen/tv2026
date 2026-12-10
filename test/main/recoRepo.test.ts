import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'tv2026-reco-'))
vi.mock('electron', () => ({ app: { getPath: () => dir } }))

const { initDatabase, closeDatabase, getDb } = await import('../../src/main/store/db')
const reco = await import('../../src/main/store/recoRepo')

const NOW = Date.UTC(2026, 11, 10)
const NOW_SECS = Math.floor(NOW / 1000)

function seed(): void {
  const db = getDb()
  const cat = db.prepare(
    'INSERT INTO vod_categories (category_id, category_name, parent_id, updated_at) VALUES (?, ?, 0, 0)'
  )
  cat.run('thr', 'Thrillers')
  cat.run('com', 'Comédies')
  const vod = db.prepare(
    `INSERT INTO vod_streams (stream_id, name, stream_icon, rating, container_extension,
       category_id, year, added_at, updated_at) VALUES (?, ?, NULL, ?, 'mkv', ?, 2024, ?, 0)`
  )
  vod.run(1, 'Vu thriller', 7, 'thr', NOW_SECS - 400 * 86400)
  vod.run(2, 'Thriller bien noté', 8.5, 'thr', NOW_SECS - 400 * 86400)
  vod.run(3, 'Thriller récent', 6.5, 'thr', NOW_SECS - 2 * 86400)
  vod.run(4, 'Thriller écarté', 9.5, 'thr', NOW_SECS - 400 * 86400)
  vod.run(5, 'Comédie', 9, 'com', NOW_SECS - 400 * 86400)
  db.prepare(
    `INSERT INTO watch_progress (kind, item_id, position_secs, duration_secs, watched,
       updated_at, name) VALUES ('movie', 1, 0, 6000, 1, ?, 'Vu thriller')`
  ).run(NOW - 86400_000)
}

describe('recoRepo', () => {
  beforeAll(() => {
    initDatabase()
  })
  afterAll(() => {
    closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  })

  it('weighs watched above started and halves old signals', () => {
    const w = reco.weighCategories(
      [
        { kind: 'movie', categoryId: 'a', source: 'watched', at: NOW },
        { kind: 'movie', categoryId: 'b', source: 'started', at: NOW },
        { kind: 'movie', categoryId: 'b', source: 'favorite', at: NOW - 200 * 86400_000 },
        { kind: 'movie', categoryId: null, source: 'watched', at: NOW }
      ],
      NOW
    )
    expect(w).toEqual([
      { kind: 'movie', categoryId: 'a', weight: 3 },
      { kind: 'movie', categoryId: 'b', weight: 3 }
    ])
  })

  it('interleaves categories', () => {
    expect(reco.interleave([[1, 2, 3], [10], [20, 21]], 5)).toEqual([1, 10, 20, 2, 21])
  })

  it('suggests unseen titles of the watched category, with a reason, minus dismissed ones', () => {
    seed()
    reco.dismiss('movie', 4, NOW)
    const items = reco.forYou({ kind: 'movie' }, NOW)
    const ids = items.map((i) => i.itemId)
    expect(ids).not.toContain(1) // already watched
    expect(ids).not.toContain(4) // dismissed
    expect(ids).not.toContain(5) // other category, no signal
    expect(ids).toEqual(expect.arrayContaining([2, 3]))
    const recent = items.find((i) => i.itemId === 3)!
    expect(recent.reasonKind).toBe('recent')
    expect(recent.reason).toBe('Ajouté récemment dans Thrillers')
    expect(items.find((i) => i.itemId === 2)!.reason).toBe(
      'Parce que tu regardes souvent Thrillers'
    )
  })

  it('finds similar titles in the same category, excluding the title itself', () => {
    const ids = reco.similar({ kind: 'movie', itemId: 2 }).map((i) => i.itemId)
    expect(ids).toContain(3)
    expect(ids).not.toContain(2)
    expect(ids).not.toContain(5)
  })

  it('resets dismissed titles', () => {
    expect(reco.countDismissed()).toBe(1)
    expect(reco.resetDismissed()).toBe(1)
    expect(reco.forYou({ kind: 'movie' }, NOW).map((i) => i.itemId)).toContain(4)
  })
})
