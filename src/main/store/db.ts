/**
 * SQLite connections + migration runner. All raw SQL lives in the store/ layer
 * — other modules use the repositories.
 *
 * Two connections:
 *  - the ACTIVE SOURCE database (`getDb()`): provider-dependent data
 *    (catalogues, EPG, progress, favorites, reminders, downloads…). One file per
 *    IPTV source; swapped by `openSourceDatabase()` when the user switches.
 *  - the APP database (`getAppDb()`, userData/app.db): settings and the
 *    Bibliothèque, shared by every source.
 */

import { existsSync, mkdirSync, rmSync } from 'fs'
import { dirname, join } from 'path'
import Database from 'better-sqlite3'
import { app } from 'electron'
import {
  APP_MIGRATIONS,
  LATEST_VERSION,
  LIBRARY_COLUMNS,
  MIGRATIONS,
  type Migration
} from './schema'
import { SEARCH_NORM_FN, normalizeForSearch } from './searchText'
import { backfillLanguageTags } from './langBackfill'

/** Historical single-source database file (also the placeholder with no source). */
export const DEFAULT_SOURCE_DB_FILE = 'tv2026.db'
const APP_DB_FILE = 'app.db'

let db: Database.Database | null = null
let dbFile: string | null = null
let appDb: Database.Database | null = null
let activeSourceId: string | null = null

function userPath(file: string): string {
  // app.getPath('userData') is per-OS app data dir; safe + writable.
  return join(app.getPath('userData'), file)
}

/** Apply pending migrations using the SQLite user_version pragma. */
function migrate(conn: Database.Database, migrations: readonly Migration[]): void {
  const current = conn.pragma('user_version', { simple: true }) as number
  for (const m of migrations) {
    if (m.version > current) {
      const run = conn.transaction(() => {
        conn.exec(m.up)
        conn.pragma(`user_version = ${m.version}`)
      })
      run()
    }
  }
}

function openConnection(path: string): Database.Database {
  mkdirSync(dirname(path), { recursive: true })
  const conn = new Database(path)
  conn.pragma('journal_mode = WAL')
  conn.pragma('foreign_keys = ON')
  conn.pragma('synchronous = NORMAL')
  return conn
}

/**
 * Create app.db. On the first run after the multi-source update, the settings
 * and Bibliothèque rows of the historical tv2026.db are imported in the SAME
 * transaction as the schema creation (all or nothing).
 */
function createAppSchema(conn: Database.Database): void {
  const current = conn.pragma('user_version', { simple: true }) as number
  if (current >= 1) return migrate(conn, APP_MIGRATIONS)
  const legacy = userPath(DEFAULT_SOURCE_DB_FILE)
  const hasLegacy = existsSync(legacy)
  if (hasLegacy) conn.prepare('ATTACH DATABASE ? AS legacy').run(legacy)
  try {
    conn.transaction(() => {
      conn.exec(APP_MIGRATIONS[0]!.up)
      if (hasLegacy) {
        const tables = new Set(
          (
            conn.prepare(`SELECT name FROM legacy.sqlite_master WHERE type = 'table'`).all() as {
              name: string
            }[]
          ).map((r) => r.name)
        )
        if (tables.has('settings')) {
          conn.exec(
            'INSERT OR IGNORE INTO settings (key, value) SELECT key, value FROM legacy.settings'
          )
        }
        if (tables.has('library_items')) {
          conn.exec(
            `INSERT OR IGNORE INTO library_items (${LIBRARY_COLUMNS})
             SELECT ${LIBRARY_COLUMNS} FROM legacy.library_items`
          )
        }
        if (tables.has('library_meta')) {
          conn.exec(
            'INSERT OR IGNORE INTO library_meta (key, value) SELECT key, value FROM legacy.library_meta'
          )
        }
      }
      conn.pragma('user_version = 1')
    })()
  } finally {
    if (hasLegacy) conn.exec('DETACH DATABASE legacy')
  }
  migrate(conn, APP_MIGRATIONS)
}

/** Open (or return) the app-wide database. */
export function initAppDatabase(): Database.Database {
  if (appDb) return appDb
  const conn = openConnection(userPath(APP_DB_FILE))
  createAppSchema(conn)
  appDb = conn
  return appDb
}

/**
 * Open the database of a source (closing the previous one) and run the
 * per-source migrations. `file` is relative to userData.
 */
export function openSourceDatabase(file: string, sourceId: string | null): Database.Database {
  closeSourceDatabase()
  const conn = openConnection(userPath(file))
  // Title normaliser used by the tolerant search (accents, case, punctuation).
  conn.function(SEARCH_NORM_FN, { deterministic: true }, normalizeForSearch)
  try {
    migrate(conn, MIGRATIONS)
  } catch (e) {
    conn.close()
    throw e
  }
  try {
    // Language tags of rows imported before they existed (no re-import needed).
    backfillLanguageTags(conn)
  } catch {
    // Best effort: rows keep lang_v = 0 and are tried again at the next start.
  }
  db = conn
  dbFile = file
  activeSourceId = sourceId
  return db
}

/**
 * Open the app database and a source database (default: tv2026.db, no source
 * id). Returns the source connection.
 */
export function initDatabase(
  opts: { dbFile?: string; sourceId?: string | null } = {}
): Database.Database {
  initAppDatabase()
  if (db) return db
  return openSourceDatabase(opts.dbFile ?? DEFAULT_SOURCE_DB_FILE, opts.sourceId ?? null)
}

/** Active source connection; throws if not initialized. */
export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialized — call initDatabase() first.')
  return db
}

/** App-wide connection (settings, Bibliothèque); throws if not initialized. */
export function getAppDb(): Database.Database {
  if (!appDb) throw new Error('App database not initialized — call initDatabase() first.')
  return appDb
}

/** Id of the source whose database is open (null: placeholder, no source). */
export function getActiveSourceId(): string | null {
  return activeSourceId
}

/** File (relative to userData) of the open source database. */
export function getSourceDbFile(): string | null {
  return dbFile
}

/** Close the source connection only (source switch). */
export function closeSourceDatabase(): void {
  if (db) {
    db.close()
    db = null
    dbFile = null
    activeSourceId = null
  }
}

/** Delete a (closed) source database file and its WAL side files. */
export function deleteSourceDatabaseFile(file: string): void {
  if (dbFile === file) throw new Error('Cannot delete the open source database.')
  const base = userPath(file)
  for (const p of [base, `${base}-wal`, `${base}-shm`]) {
    if (existsSync(p)) rmSync(p, { force: true })
  }
}

/** Close both connections (graceful shutdown). */
export function closeDatabase(): void {
  closeSourceDatabase()
  if (appDb) {
    appDb.close()
    appDb = null
  }
}

export { LATEST_VERSION }
