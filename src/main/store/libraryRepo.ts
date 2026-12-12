/**
 * Typed repository for library_items: the video files on disk shown in the
 * Bibliothèque. Filled by finished downloads / recordings, the one-time
 * backfill from download_history and the folder scan ("Actualiser").
 *
 * Lives in the APP database: files on disk stay listed and playable whatever
 * the active IPTV source. Each row remembers the source its stream/series ids
 * refer to (`source_id`); under another source those ids are hidden so they
 * never point at (or record progress on) an unrelated title.
 */

import path from 'path'
import type { LibraryItem, LibraryKind, LibrarySource, MediaTracks } from '@shared/index'
import { languageTagsFor, languagesFromTracks } from '@shared/languages'
import { getActiveSourceId, getAppDb as getDb } from './db'
import { pathKey } from '../library/libraryLogic'

interface LibraryRow {
  id: number
  kind: LibraryKind
  source: LibrarySource
  stream_id: number | null
  series_id: number | null
  series_name: string | null
  season: number | null
  episode: number | null
  title: string
  image: string | null
  file_path: string
  size_bytes: number | null
  container_extension: string | null
  added_at: number
  source_id: string | null
  tracks_json?: string | null
  probe_audio?: string | null
  probe_subfr?: number | null
}

function parseTracks(json: string | null | undefined): MediaTracks | null {
  if (!json) return null
  try {
    const t = JSON.parse(json) as MediaTracks
    return Array.isArray(t.audio) && Array.isArray(t.subtitles) ? t : null
  } catch {
    return null
  }
}

/** True when the row's provider ids belong to the active source (or are untagged). */
function idsVisible(r: LibraryRow): boolean {
  return r.source_id === null || r.source_id === getActiveSourceId()
}

function mapRow(r: LibraryRow): LibraryItem {
  const own = idsVisible(r)
  // Tags of the title, then of the file name ("Dune.2021.MULTi.1080p.mkv");
  // the tracks read from the file win when they tell.
  const tags = languageTagsFor(r.title, path.basename(r.file_path))
  return {
    id: r.id,
    kind: r.kind,
    source: r.source,
    streamId: own ? r.stream_id : null,
    seriesId: own ? r.series_id : null,
    seriesName: r.series_name,
    season: r.season,
    episode: r.episode,
    title: r.title,
    image: r.image,
    filePath: r.file_path,
    sizeBytes: r.size_bytes,
    addedAt: r.added_at,
    containerExtension: r.container_extension,
    tracks: parseTracks(r.tracks_json),
    langAudio: (r.probe_audio ?? tags.audio) as LibraryItem['langAudio'],
    subFr: r.probe_subfr != null ? r.probe_subfr === 1 : tags.subFr
  }
}

export type NewLibraryItem = Omit<LibraryItem, 'id' | 'addedAt'> & { addedAt?: number }

/** Insert, or update the entry of the same file (idempotent). */
export function upsertLibraryItem(item: NewLibraryItem): LibraryItem {
  const db = getDb()
  const existing = findLibraryItemByPath(item.filePath)
  if (existing) {
    db.prepare(
      `UPDATE library_items SET kind = ?, source = ?, stream_id = ?, series_id = ?, series_name = ?,
         season = ?, episode = ?, title = ?, image = ?, size_bytes = ?, container_extension = ?,
         source_id = ?,
         -- Another file under the same name (re-download): read its tracks again.
         probed_at = CASE WHEN size_bytes IS ? THEN probed_at ELSE NULL END,
         probe_attempts = CASE WHEN size_bytes IS ? THEN probe_attempts ELSE 0 END
       WHERE id = ?`
    ).run(
      item.kind,
      item.source,
      item.streamId,
      item.seriesId,
      item.seriesName,
      item.season,
      item.episode,
      item.title,
      item.image,
      item.sizeBytes,
      item.containerExtension,
      getActiveSourceId(),
      item.sizeBytes,
      item.sizeBytes,
      existing.id
    )
    return getLibraryItem(existing.id)!
  }
  const info = db
    .prepare(
      `INSERT INTO library_items
         (kind, source, stream_id, series_id, series_name, season, episode, title, image,
          file_path, size_bytes, container_extension, added_at, source_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      item.kind,
      item.source,
      item.streamId,
      item.seriesId,
      item.seriesName,
      item.season,
      item.episode,
      item.title,
      item.image,
      item.filePath,
      item.sizeBytes,
      item.containerExtension,
      item.addedAt ?? Date.now(),
      getActiveSourceId()
    )
  return getLibraryItem(Number(info.lastInsertRowid))!
}

/** Most recently added first. */
export function listLibraryItems(): LibraryItem[] {
  const rows = getDb()
    .prepare('SELECT * FROM library_items ORDER BY added_at DESC, id DESC')
    .all() as LibraryRow[]
  return rows.map(mapRow)
}

export function getLibraryItem(id: number): LibraryItem | null {
  const row = getDb().prepare('SELECT * FROM library_items WHERE id = ?').get(id) as
    LibraryRow | undefined
  return row ? mapRow(row) : null
}

/** Most recent entry of a catalogue movie or episode (by its stream id). */
export function findLibraryItemByStream(
  streamId: number,
  kind: 'movie' | 'episode'
): LibraryItem | null {
  const row = getDb()
    .prepare(
      `SELECT * FROM library_items
       WHERE stream_id = ? AND kind = ? AND (source_id IS NULL OR source_id = ?)
       ORDER BY added_at DESC, id DESC LIMIT 1`
    )
    .get(streamId, kind, getActiveSourceId()) as LibraryRow | undefined
  return row ? mapRow(row) : null
}

/** Entry of a file, compared with pathKey (case-insensitive on Windows). */
export function findLibraryItemByPath(filePath: string): LibraryItem | null {
  const key = pathKey(filePath)
  return listLibraryItems().find((it) => pathKey(it.filePath) === key) ?? null
}

export function removeLibraryItems(ids: number[]): void {
  if (ids.length === 0) return
  const db = getDb()
  const del = db.prepare('DELETE FROM library_items WHERE id = ?')
  db.transaction((list: number[]) => {
    for (const id of list) del.run(id)
  })(ids)
}

export function updateLibraryItemSize(id: number, sizeBytes: number): void {
  getDb().prepare('UPDATE library_items SET size_bytes = ? WHERE id = ?').run(sizeBytes, id)
}

/** Small flags of the Bibliothèque (e.g. the one-time backfill is done). */
export function getLibraryFlag(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM library_meta WHERE key = ?').get(key) as
    { value: string } | undefined
  return row?.value ?? null
}

export function setLibraryFlag(key: string, value: string): void {
  getDb()
    .prepare(
      `INSERT INTO library_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, value)
}

/** Attach untagged rows (imported from the single-source era) to a source. */
export function tagUntaggedItems(sourceId: string): number {
  return getDb()
    .prepare('UPDATE library_items SET source_id = ? WHERE source_id IS NULL')
    .run(sourceId).changes
}

// --- tracks read from the files (background probe, see library/libraryProbe) ---

/** Files whose tracks are still unknown (newest first), skipping repeated failures. */
export function listItemsToProbe(maxAttempts: number): { id: number; filePath: string }[] {
  return getDb()
    .prepare(
      `SELECT id, file_path AS filePath FROM library_items
       WHERE probed_at IS NULL AND probe_attempts < ?
       ORDER BY added_at DESC, id DESC`
    )
    .all(maxAttempts) as { id: number; filePath: string }[]
}

/** Store the tracks of a file and the language they imply (wins over the title tags). */
export function saveLibraryTracks(id: number, tracks: MediaTracks): void {
  const langs = languagesFromTracks(tracks)
  getDb()
    .prepare(
      `UPDATE library_items SET tracks_json = ?, probe_audio = ?, probe_subfr = ?, probed_at = ?
       WHERE id = ?`
    )
    .run(
      JSON.stringify(tracks),
      langs.audio,
      langs.subFr == null ? null : langs.subFr ? 1 : 0,
      Date.now(),
      id
    )
}

/** The file could not be read (missing, offline NAS, not a video): try again later, a few times. */
export function markLibraryProbeFailed(id: number): void {
  getDb()
    .prepare('UPDATE library_items SET probe_attempts = probe_attempts + 1 WHERE id = ?')
    .run(id)
}
