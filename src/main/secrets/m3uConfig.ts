/**
 * M3U configuration of the ACTIVE source (storage + encryption live in
 * sourceRegistry.ts).
 *
 * Security rules (same bar as Xtream credentials):
 *  - Remote M3U URLs and XMLTV EPG URLs often embed usernames, passwords or
 *    private tokens. They are encrypted via `safeStorage` and NEVER returned
 *    raw to the renderer.
 *  - Only a masked display string (`origin` + redacted query/path) or local file
 *    path is exposed via `M3uStatus`.
 */

import type { M3uStatus } from '@shared/index'
import { decryptM3u, getActiveSource, type M3uConfig } from './sourceRegistry'

export type { M3uConfig }

/**
 * Decrypt and return the active source's M3U config, for MAIN-PROCESS use only.
 * Returns null if the active source is not an M3U playlist or decryption fails.
 * NEVER send over IPC.
 */
export function getM3uConfig(): M3uConfig | null {
  return decryptM3u(getActiveSource())
}

/** Non-secret M3U status of the active source, safe to expose to the renderer. */
export function getM3uStatus(): M3uStatus {
  const active = getActiveSource()
  const m = active?.type === 'm3u' ? active.m3u : undefined
  if (!m) {
    return { hasConfig: false, inputKind: null, displayLocation: null, displayEpgUrl: null }
  }
  return {
    hasConfig: true,
    inputKind: m.inputKind,
    displayLocation: m.displayLocation,
    displayEpgUrl: m.displayEpgUrl ?? null
  }
}
