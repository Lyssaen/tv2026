/**
 * Orchestrates the IPTV sources: startup migration, add / edit / delete, and
 * the switch of the active source.
 *
 * A switch is: quiesce every provider user (playback, recordings, phone
 * streams, the download queue — through injected hooks), swap the per-source
 * SQLite database, then restart the background services on the new one. With
 * the connection busy and no `force`, nothing happens and the caller is told
 * who holds it, so the UI can ask the user first.
 */

import type {
  ActivateSourceResult,
  AddSourceRequest,
  SourcesState,
  SourceType,
  UpdateSourceRequest
} from '@shared/index'
import {
  DEFAULT_SOURCE_DB_FILE,
  closeSourceDatabase,
  deleteSourceDatabaseFile,
  downloadsRepo,
  getActiveSourceId,
  getSourceDbFile,
  initAppDatabase,
  libraryRepo,
  openSourceDatabase,
  settingsRepo
} from '../store'
import * as registry from '../secrets/sourceRegistry'
import { isEncryptionAvailable, usesDevEnvFallback } from '../secrets/credentials'
import { sourceWorkInFlight } from './sourceWork'

export type BusyHolder = 'download' | 'playback'

export interface SourceSwitchHooks {
  /** Who holds the provider connection right now, if anyone. */
  busyHolder(): BusyHolder | null
  /**
   * Stop playback / recordings / phone streams and pause the download queue.
   * Resolves once nothing uses the connection nor writes to the source DB.
   */
  quiesce(): Promise<void>
  /** Restart the background services on the (new) source database. */
  resume(opts: { catalogStale: boolean }): void
  /** Connection details of the active source changed (in-memory caches). */
  connectionChanged(): void
  /** Broadcast the new state (renderer, phone remotes). */
  emitChanged(state: SourcesState): void
}

const noopHooks: SourceSwitchHooks = {
  busyHolder: () => null,
  quiesce: async () => undefined,
  resume: () => undefined,
  connectionChanged: () => undefined,
  emitChanged: () => undefined
}

let hooks: SourceSwitchHooks = noopHooks
/** Serialises switches / deletions (each swaps the open database). */
let switching: Promise<unknown> | null = null

export function attachSourceHooks(h: SourceSwitchHooks): void {
  hooks = h
}

/** Test hook. */
export function __resetSourceManager(): void {
  hooks = noopHooks
  switching = null
}

export function getSourcesState(): SourcesState {
  return {
    sources: registry.listSources().map(registry.summarize),
    activeId: registry.getActiveId(),
    encryptionAvailable: isEncryptionAvailable(),
    devEnvFallback: usesDevEnvFallback()
  }
}

/** Keep the legacy `settings.sourceType` in step for code reading it. */
function syncSourceType(type: SourceType | null): void {
  if (type && settingsRepo.getSettings().sourceType !== type) {
    settingsRepo.setSettings({ sourceType: type })
  }
}

/**
 * Startup: open app.db (importing the single-source settings / library once),
 * migrate the legacy credentials into a first source, then open the active
 * source's database.
 */
export function initSources(): void {
  initAppDatabase()
  const migrated = registry.migrateLegacySources(settingsRepo.getSettings().sourceType)
  if (migrated?.activeId) libraryRepo.tagUntaggedItems(migrated.activeId)
  let active = registry.getActiveSource()
  if (!active && registry.listSources().length > 0) {
    // Registry without an active entry (e.g. edited by hand): take the first.
    active = registry.listSources()[0]!
    registry.setActiveId(active.id)
  }
  openSourceDatabase(active?.dbFile ?? DEFAULT_SOURCE_DB_FILE, active?.id ?? null)
  syncSourceType(active?.type ?? null)
}

async function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  if (switching) throw new Error('Un changement de source est déjà en cours.')
  if (sourceWorkInFlight() > 0) {
    throw new Error('Mise à jour du catalogue en cours : réessayez quand elle sera terminée.')
  }
  const run = fn()
  switching = run
  try {
    return await run
  } finally {
    switching = null
  }
}

/** Quiesce, swap the source database, resume. Restores the previous one on failure. */
async function swapTo(target: registry.StoredSource | null, catalogStale: boolean): Promise<void> {
  const prevId = getActiveSourceId()
  const prevFile = getSourceDbFile() ?? DEFAULT_SOURCE_DB_FILE
  await hooks.quiesce()
  try {
    openSourceDatabase(target?.dbFile ?? DEFAULT_SOURCE_DB_FILE, target?.id ?? null)
    registry.setActiveId(target?.id ?? null)
  } catch (e) {
    openSourceDatabase(prevFile, prevId)
    if (prevId && registry.getSource(prevId)) registry.setActiveId(prevId)
    hooks.resume({ catalogStale: false })
    throw e
  }
  // Downloads interrupted by the switch on this source: back to a coherent state.
  downloadsRepo.reconcileOnStartup()
  syncSourceType(target?.type ?? null)
  hooks.resume({ catalogStale })
}

/** Add a source. The first one becomes active (it adopts the placeholder DB). */
export async function addSource(req: AddSourceRequest): Promise<SourcesState> {
  const wasEmpty = registry.listSources().length === 0
  const created = registry.createSource(req)
  if (wasEmpty) {
    // The placeholder DB may hold a dev `.env` catalogue: start clean.
    await exclusive(() => swapTo(created, true))
  }
  const state = getSourcesState()
  hooks.emitChanged(state)
  return state
}

/** Rename / edit a source. Editing the active one invalidates its caches. */
export function updateSource(req: UpdateSourceRequest): SourcesState {
  const { connectionChanged } = registry.updateSource(req.id, req)
  if (connectionChanged && registry.getActiveId() === req.id) hooks.connectionChanged()
  const state = getSourcesState()
  hooks.emitChanged(state)
  return state
}

/**
 * Delete a source and its database. The active source can only be deleted
 * when it is the last one (activate another first otherwise); the app then
 * goes back to the empty placeholder database.
 */
export async function removeSource(id: string): Promise<SourcesState> {
  const source = registry.getSource(id)
  if (!source) throw new Error('Source introuvable.')
  if (registry.getActiveId() === id) {
    if (registry.listSources().length > 1) {
      throw new Error('Activez une autre source avant de supprimer celle-ci.')
    }
    await exclusive(async () => {
      await hooks.quiesce()
      registry.deleteSource(id)
      // Close it, wipe it, then reopen the (fresh) placeholder database.
      closeSourceDatabase()
      deleteSourceDatabaseFile(source.dbFile)
      openSourceDatabase(DEFAULT_SOURCE_DB_FILE, null)
      hooks.resume({ catalogStale: true })
    })
  } else {
    registry.deleteSource(id)
    deleteSourceDatabaseFile(source.dbFile)
  }
  const state = getSourcesState()
  hooks.emitChanged(state)
  return state
}

/**
 * Make `id` the active source. Busy connection + no `force` → nothing done,
 * `{ switched: false, busy }` so the UI can ask the user.
 */
export async function activateSource(id: string, force = false): Promise<ActivateSourceResult> {
  const target = registry.getSource(id)
  if (!target) throw new Error('Source introuvable.')
  if (registry.getActiveId() === id && getActiveSourceId() === id) {
    return { switched: true, state: getSourcesState() }
  }
  const busy = hooks.busyHolder()
  if (busy && !force) return { switched: false, busy, state: getSourcesState() }
  await exclusive(() => swapTo(target, false))
  const state = getSourcesState()
  hooks.emitChanged(state)
  return { switched: true, state }
}
