/**
 * Local recommendations, computed from SQLite only (no network):
 *
 * 1. A taste profile: how much the user watches / pins each category. Sources are
 *    watch_progress (a watched title weighs more than a started one, a recent one
 *    more than an old one) and favorites.
 * 2. Candidates: well-rated, recent titles from those categories that the user has
 *    not started, pinned or dismissed (« Pas intéressé »).
 * 3. A diversified mix (a few per category), each with a French reason.
 *
 * Without any history, it falls back to well-rated recent additions.
 */

import type {
  ForYouRequest,
  RecoItem,
  RecoKind,
  RecoReasonKind,
  SimilarRequest
} from '@shared/index'
import { getDb } from './db'

const DAY_MS = 86_400_000
/** A title added within this window counts as "recent" (epoch seconds math). */
const RECENT_SECS = 21 * 86_400
/** Categories of the profile used to pick candidates. */
const TOP_CATEGORIES = 5
/** Max suggestions from one category in the « Pour toi » mix. */
const PER_CATEGORY = 4

export interface CategoryWeight {
  kind: RecoKind
  categoryId: string
  weight: number
}

interface TasteSignal {
  kind: RecoKind
  categoryId: string | null
  /** 'watched' | 'started' | 'favorite' */
  source: 'watched' | 'started' | 'favorite'
  /** Epoch ms of the signal. */
  at: number
}

/**
 * Pure: turn raw signals into per-category weights (exported for tests).
 * Watched 3, started 2, favorite 2; a signal older than 90 days counts half.
 */
export function weighCategories(signals: TasteSignal[], now: number): CategoryWeight[] {
  const byKey = new Map<string, CategoryWeight>()
  for (const s of signals) {
    if (!s.categoryId) continue
    const base = s.source === 'watched' ? 3 : 2
    const age = now - s.at
    const w = age > 90 * DAY_MS ? base / 2 : base
    const key = `${s.kind}:${s.categoryId}`
    const cur = byKey.get(key)
    if (cur) cur.weight += w
    else byKey.set(key, { kind: s.kind, categoryId: s.categoryId, weight: w })
  }
  return [...byKey.values()].sort((a, b) => b.weight - a.weight)
}

/** Pure: the reason shown under a suggestion (exported for tests). */
export function reasonText(kind: RecoReasonKind, categoryName: string | null): string {
  const cat = categoryName ?? 'une catégorie que tu aimes'
  switch (kind) {
    case 'taste':
      return `Parce que tu regardes souvent ${cat}`
    case 'recent':
      return `Ajouté récemment dans ${cat}`
    case 'similar':
      return `Dans la même catégorie : ${cat}`
    case 'popular':
      return 'Bien noté et ajouté récemment'
  }
}

/**
 * Pure: score a candidate. Rating (0-10, unknown = 5) drives it; the category
 * weight and a recent add date lift it.
 */
export function scoreCandidate(
  rating: number | null,
  addedAtSecs: number | null,
  categoryWeight: number,
  nowSecs: number
): number {
  const r = rating != null && rating > 0 ? Math.min(rating, 10) : 5
  const recent = addedAtSecs != null && nowSecs - addedAtSecs < RECENT_SECS ? 1.5 : 0
  return r + recent + Math.log2(1 + categoryWeight)
}

// ---------------------------------------------------------------------------

function tasteSignals(): TasteSignal[] {
  const db = getDb()
  const movies = db
    .prepare(
      `SELECT 'movie' AS kind, v.category_id AS categoryId,
              CASE WHEN p.watched = 1 THEN 'watched' ELSE 'started' END AS source,
              p.updated_at AS at
         FROM watch_progress p JOIN vod_streams v ON v.stream_id = p.item_id
        WHERE p.kind = 'movie'`
    )
    .all() as TasteSignal[]
  // One signal per series (its most recent episode), not one per episode.
  const series = db
    .prepare(
      `SELECT 'series' AS kind, s.category_id AS categoryId,
              CASE WHEN MAX(p.watched) = 1 THEN 'watched' ELSE 'started' END AS source,
              MAX(p.updated_at) AS at
         FROM watch_progress p JOIN series s ON s.series_id = p.series_id
        WHERE p.kind = 'series' AND p.series_id IS NOT NULL
        GROUP BY p.series_id`
    )
    .all() as TasteSignal[]
  const favorites = db
    .prepare(
      `SELECT kind, category_id AS categoryId, 'favorite' AS source, added_at AS at
         FROM favorites WHERE kind IN ('movie', 'series')`
    )
    .all() as TasteSignal[]
  return [...movies, ...series, ...favorites]
}

interface CandidateRow {
  itemId: number
  name: string
  image: string | null
  rating: number | null
  year: number | null
  categoryId: string
  categoryName: string | null
  containerExtension: string | null
  addedAt: number | null
}

/** Titles to leave out: started, pinned or dismissed. */
const EXCLUDE_MOVIES = `
  v.stream_id NOT IN (SELECT item_id FROM watch_progress WHERE kind = 'movie')
  AND v.stream_id NOT IN (SELECT item_id FROM favorites WHERE kind = 'movie')
  AND v.stream_id NOT IN (SELECT item_id FROM reco_dismissed WHERE kind = 'movie')`
const EXCLUDE_SERIES = `
  s.series_id NOT IN (SELECT series_id FROM watch_progress
                       WHERE kind = 'series' AND series_id IS NOT NULL)
  AND s.series_id NOT IN (SELECT item_id FROM favorites WHERE kind = 'series')
  AND s.series_id NOT IN (SELECT item_id FROM reco_dismissed WHERE kind = 'series')`

function movieCandidates(where: string, params: unknown[], limit: number): CandidateRow[] {
  return getDb()
    .prepare(
      `SELECT v.stream_id AS itemId, v.name, v.stream_icon AS image, v.rating, v.year,
              v.category_id AS categoryId, c.category_name AS categoryName,
              v.container_extension AS containerExtension, v.added_at AS addedAt
         FROM vod_streams v LEFT JOIN vod_categories c ON c.category_id = v.category_id
        WHERE ${where} AND ${EXCLUDE_MOVIES}
        ORDER BY COALESCE(v.rating, 5) DESC, COALESCE(v.added_at, 0) DESC
        LIMIT ?`
    )
    .all(...params, limit) as CandidateRow[]
}

function seriesCandidates(where: string, params: unknown[], limit: number): CandidateRow[] {
  return getDb()
    .prepare(
      `SELECT s.series_id AS itemId, s.name, s.cover AS image, s.rating, s.year,
              s.category_id AS categoryId, c.category_name AS categoryName,
              NULL AS containerExtension, s.last_modified AS addedAt
         FROM series s LEFT JOIN series_categories c ON c.category_id = s.category_id
        WHERE ${where} AND ${EXCLUDE_SERIES}
        ORDER BY COALESCE(s.rating, 5) DESC, COALESCE(s.last_modified, 0) DESC
        LIMIT ?`
    )
    .all(...params, limit) as CandidateRow[]
}

function toItem(kind: RecoKind, row: CandidateRow, reasonKind: RecoReasonKind): RecoItem {
  return {
    kind,
    itemId: row.itemId,
    name: row.name,
    image: row.image,
    rating: row.rating,
    year: row.year,
    categoryId: row.categoryId,
    categoryName: row.categoryName,
    containerExtension: row.containerExtension,
    addedAt: row.addedAt,
    reasonKind,
    reason: reasonText(reasonKind, row.categoryName)
  }
}

/** Pure: interleave per-category lists so one category does not fill the row. */
export function interleave<T>(lists: T[][], limit: number): T[] {
  const out: T[] = []
  for (let i = 0; out.length < limit; i++) {
    let any = false
    for (const l of lists) {
      if (i < l.length) {
        any = true
        out.push(l[i]!)
        if (out.length >= limit) break
      }
    }
    if (!any) break
  }
  return out
}

/** « Recommandé pour toi ». */
export function forYou(req: ForYouRequest = {}, now = Date.now()): RecoItem[] {
  const limit = Math.min(Math.max(req.limit ?? 18, 1), 60)
  const nowSecs = Math.floor(now / 1000)
  const kinds: RecoKind[] = req.kind ? [req.kind] : ['movie', 'series']
  const profile = weighCategories(tasteSignals(), now).filter((c) => kinds.includes(c.kind))

  if (profile.length === 0) {
    const lists = kinds.map((k) =>
      (k === 'movie'
        ? movieCandidates('v.rating IS NOT NULL', [], limit)
        : seriesCandidates('s.rating IS NOT NULL', [], limit)
      )
        .sort(
          (a, b) =>
            scoreCandidate(b.rating, b.addedAt, 0, nowSecs) -
            scoreCandidate(a.rating, a.addedAt, 0, nowSecs)
        )
        .map((r) => toItem(k, r, 'popular'))
    )
    return interleave(lists, limit)
  }

  const lists: RecoItem[][] = []
  for (const cat of profile.slice(0, TOP_CATEGORIES)) {
    const rows =
      cat.kind === 'movie'
        ? movieCandidates('v.category_id = ?', [cat.categoryId], PER_CATEGORY * 3)
        : seriesCandidates('s.category_id = ?', [cat.categoryId], PER_CATEGORY * 3)
    lists.push(
      rows
        .map((r) => ({ r, score: scoreCandidate(r.rating, r.addedAt, cat.weight, nowSecs) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, PER_CATEGORY)
        .map(({ r }) =>
          toItem(
            cat.kind,
            r,
            r.addedAt != null && nowSecs - r.addedAt < RECENT_SECS ? 'recent' : 'taste'
          )
        )
    )
  }
  return interleave(lists, limit)
}

/** « Si tu aimes… » on a movie or series page: same category, best first. */
export function similar(req: SimilarRequest): RecoItem[] {
  const limit = Math.min(Math.max(req.limit ?? 12, 1), 40)
  const db = getDb()
  if (req.kind === 'movie') {
    const self = db
      .prepare('SELECT category_id AS categoryId, year FROM vod_streams WHERE stream_id = ?')
      .get(req.itemId) as { categoryId: string | null; year: number | null } | undefined
    if (!self?.categoryId) return []
    return movieCandidates(
      'v.category_id = ? AND v.stream_id <> ?',
      [self.categoryId, req.itemId],
      limit
    ).map((r) => toItem('movie', r, 'similar'))
  }
  const self = db
    .prepare('SELECT category_id AS categoryId FROM series WHERE series_id = ?')
    .get(req.itemId) as { categoryId: string | null } | undefined
  if (!self?.categoryId) return []
  return seriesCandidates(
    's.category_id = ? AND s.series_id <> ?',
    [self.categoryId, req.itemId],
    limit
  ).map((r) => toItem('series', r, 'similar'))
}

/** « Pas intéressé »: never suggest this title again (until reset). */
export function dismiss(kind: RecoKind, itemId: number, now = Date.now()): void {
  getDb()
    .prepare(
      `INSERT INTO reco_dismissed (kind, item_id, dismissed_at) VALUES (?, ?, ?)
       ON CONFLICT(kind, item_id) DO UPDATE SET dismissed_at = excluded.dismissed_at`
    )
    .run(kind, itemId, now)
}

/** Forget every « Pas intéressé ». Returns how many were cleared. */
export function resetDismissed(): number {
  return getDb().prepare('DELETE FROM reco_dismissed').run().changes
}

export function countDismissed(): number {
  return (getDb().prepare('SELECT COUNT(*) AS n FROM reco_dismissed').get() as { n: number }).n
}
