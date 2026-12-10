/**
 * Xtream credentials of the ACTIVE source (see sourceRegistry.ts for storage).
 *
 * Security rules:
 *  - The password is encrypted with the OS keychain (safeStorage) inside
 *    `userData/sources.json`. It NEVER touches SQLite or logs.
 *  - getCredentials() returns the decrypted creds for main-process use only;
 *    it must never be sent over IPC. The renderer only ever sees CredentialsStatus.
 */

import { join } from 'path'
import { readFileSync, existsSync } from 'fs'
import { app, safeStorage } from 'electron'
import type { CredentialsStatus, XtreamCredentials } from '@shared/index'
import { getM3uStatus } from './m3uConfig'
import { decryptXtream, getActiveSource, listSources, normalizeBaseUrl } from './sourceRegistry'

/**
 * DEV ONLY: credentials from the repo's `.env` (XTREAM_URL / XTREAM_USER /
 * XTREAM_PASS), so the app can be launched and driven end-to-end (Playwright)
 * without typing them into the UI. Never active in a packaged build, never
 * written anywhere, and only used when nothing is stored via safeStorage.
 */
let devEnvCache: XtreamCredentials | null | undefined
export function devEnvCredentials(): XtreamCredentials | null {
  if (devEnvCache !== undefined) return devEnvCache
  devEnvCache = null
  if (app.isPackaged) return null
  const env: Record<string, string | undefined> = { ...process.env }
  // `electron-vite dev` runs with the repo as app path; `electron out/main/index.js`
  // (Playwright) with out/main — look a couple of levels up for the repo's .env.
  const appPath = app.getAppPath()
  const file = [appPath, join(appPath, '..'), join(appPath, '..', '..')]
    .map((d) => join(d, '.env'))
    .find((f) => existsSync(f))
  if (file) {
    for (const line of readFileSync(file, 'utf-8').split(/\r?\n/)) {
      const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
      if (m && env[m[1]!] === undefined) env[m[1]!] = m[2]!.replace(/^(['"])(.*)\1$/, '$2')
    }
  }
  const baseUrl = env['XTREAM_URL'],
    username = env['XTREAM_USER'],
    password = env['XTREAM_PASS']
  if (baseUrl && username && password) {
    devEnvCache = { baseUrl: normalizeBaseUrl(baseUrl), username: username.trim(), password }
  }
  return devEnvCache
}

/** True if OS-level encryption is available (always check before setting). */
export function isEncryptionAvailable(): boolean {
  return safeStorage.isEncryptionAvailable()
}

/** True when no source is stored and the dev-only `.env` credentials are used. */
export function usesDevEnvFallback(): boolean {
  return listSources().length === 0 && devEnvCredentials() !== null
}

/**
 * Decrypt and return the ACTIVE source's Xtream credentials, for MAIN-PROCESS
 * use only. Null if the active source is an M3U playlist, none is configured or
 * decryption fails. Dev builds fall back to `.env` while no source is stored.
 * NEVER send over IPC.
 */
export function getCredentials(): XtreamCredentials | null {
  if (listSources().length === 0) return devEnvCredentials()
  return decryptXtream(getActiveSource())
}

/** Non-secret status of the active source, safe to expose to the renderer. */
export function getCredentialsStatus(): CredentialsStatus {
  const active = getActiveSource()
  const dev = listSources().length === 0 ? devEnvCredentials() : null
  const xtream = active?.type === 'xtream' ? active.xtream : undefined
  const hasXtreamCredentials = Boolean(xtream) || dev !== null
  const m3u = getM3uStatus()
  const sourceType = active?.type ?? 'xtream'
  return {
    hasCredentials: sourceType === 'm3u' ? m3u.hasConfig : hasXtreamCredentials,
    sourceType,
    hasXtreamCredentials,
    baseUrl: xtream?.baseUrl ?? dev?.baseUrl ?? null,
    username: xtream?.username ?? dev?.username ?? null,
    m3u,
    encryptionAvailable: isEncryptionAvailable()
  }
}
