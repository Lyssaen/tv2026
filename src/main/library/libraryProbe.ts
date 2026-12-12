/**
 * Background reading of the audio / subtitle tracks of the Bibliothèque files.
 *
 * Local files only: no provider connection, so the ConnectionLock is not
 * involved (probeMedia with `lock: null`). One file at a time with a pause
 * between two (low priority: a few MB read by mpv per file, nothing while
 * nothing is left). Started a while after launch, after a finished download and
 * whenever the Bibliothèque is listed; the renderer is told when rows changed.
 */
import { libraryRepo } from '../store'
import { probeMedia } from '../quality/mediaProbe'
import { resolveMpvBinary } from '../player/mpvBinary'
import { resolveLibraryFile } from './scanLibrary'
import { appLog } from '../log/logger'

/** A file that failed this many times is left alone (until it changes). */
export const MAX_PROBE_ATTEMPTS = 3
const PAUSE_BETWEEN_MS = 1_500
const PROBE_TIMEOUT_MS = 30_000

let stopped = false
/** Failed during this session: not retried before the next launch (offline NAS…). */
const failedThisSession = new Set<number>()

export interface LibraryProbeDeps {
  listToProbe: typeof libraryRepo.listItemsToProbe
  save: typeof libraryRepo.saveLibraryTracks
  markFailed: typeof libraryRepo.markLibraryProbeFailed
  resolveFile: (filePath: string) => Promise<string | null>
  binary: () => string | null
  probe: typeof probeMedia
  sleep: (ms: number) => Promise<void>
  onChanged: () => void
}

const defaultDeps = (): LibraryProbeDeps => ({
  listToProbe: libraryRepo.listItemsToProbe,
  save: libraryRepo.saveLibraryTracks,
  markFailed: libraryRepo.markLibraryProbeFailed,
  resolveFile: resolveLibraryFile,
  binary: resolveMpvBinary,
  probe: probeMedia,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  onChanged: () => undefined
})

/**
 * Probe every file still unknown, one at a time. Returns how many were read.
 * Exported for the tests; the app uses kickLibraryProbe().
 */
export async function probePendingLibraryFiles(deps: LibraryProbeDeps): Promise<number> {
  const binary = deps.binary()
  if (!binary) return 0
  let done = 0
  const failed = (id: number): void => {
    failedThisSession.add(id)
    deps.markFailed(id)
  }
  for (const item of deps.listToProbe(MAX_PROBE_ATTEMPTS)) {
    if (stopped) break
    if (failedThisSession.has(item.id)) continue
    const file = await deps.resolveFile(item.filePath)
    if (!file) {
      failed(item.id)
      continue
    }
    const out = await deps.probe(file, {
      binary,
      userAgent: 'TV2026',
      lock: null,
      timeoutMs: PROBE_TIMEOUT_MS
    })
    if (out.kind === 'ok' && out.tracks) {
      deps.save(item.id, out.tracks)
      done++
      deps.onChanged()
    } else {
      failed(item.id)
    }
    await deps.sleep(PAUSE_BETWEEN_MS)
  }
  return done
}

let deps: LibraryProbeDeps = defaultDeps()
let running: Promise<void> | null = null
let again = false

/** Called when rows got their tracks (the renderer reloads the Bibliothèque). */
export function attachLibraryProbe(onChanged: () => void): void {
  deps = { ...defaultDeps(), onChanged }
  stopped = false
}

/** Start a pass (or schedule one more after the current pass). Never throws. */
export function kickLibraryProbe(): void {
  if (stopped) return
  if (running) {
    again = true
    return
  }
  running = (async () => {
    do {
      again = false
      try {
        const n = await probePendingLibraryFiles(deps)
        if (n > 0) appLog.info('library', `Pistes audio / sous-titres lues : ${n} fichier(s)`)
      } catch (e) {
        appLog.warn('library', `Lecture des pistes impossible : ${(e as Error).message}`)
      }
    } while (again && !stopped)
  })().finally(() => {
    running = null
  })
}

/** App shutdown: no new probe starts (the running mpv ends within its timeout). */
export function stopLibraryProbe(): void {
  stopped = true
}
