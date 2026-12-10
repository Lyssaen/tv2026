/**
 * Registry of the configured IPTV sources (Xtream Codes or M3U playlists).
 *
 * Stored in `userData/sources.json` (mode 0o600), never in SQLite. Secret parts
 * are encrypted with Electron `safeStorage` exactly like the former single
 * source files (`credentials.json` / `m3u.json`):
 *  - Xtream: the password (base URL + username stay in clear);
 *  - M3U: the remote playlist URL and the explicit XMLTV URL (a local file path
 *    is kept in clear, only a masked URL is ever shown).
 * Decrypted values are for MAIN-PROCESS use only: the renderer only sees
 * `IptvSourceSummary`.
 *
 * Each source owns its own SQLite file (`dbFile`, relative to userData) for the
 * provider-dependent data (catalogues, EPG, progress, favorites…). The first
 * source adopts the historical `tv2026.db` so existing data stays in place.
 */

import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { app, safeStorage } from 'electron'
import type {
  IptvSourceSummary,
  M3uInputKind,
  M3uSourceInput,
  SourceType,
  XtreamCredentials,
  XtreamSourceInput
} from '@shared/index'
import { maskUrlForDisplay } from '../m3u/maskUrl'

/** Historical single-source database: adopted by the first source. */
export const LEGACY_DB_FILE = 'tv2026.db'
const REGISTRY_FILE = 'sources.json'
const LEGACY_CREDS_FILE = 'credentials.json'
const LEGACY_M3U_FILE = 'm3u.json'
export const SOURCE_NAME_MAX = 60

export interface StoredXtream {
  baseUrl: string
  username: string
  /** base64 of the safeStorage-encrypted password. */
  passwordEnc: string
}

export interface StoredM3u {
  inputKind: M3uInputKind
  /** Encrypted URL (base64 safeStorage blob) when inputKind === 'url'. */
  locationEnc?: string
  /** Plain absolute path when inputKind === 'file'. */
  locationPlain?: string
  displayLocation: string
  /** Encrypted explicit EPG URL (base64 safeStorage blob), if configured. */
  epgUrlEnc?: string | null
  displayEpgUrl?: string | null
}

export interface StoredSource {
  id: string
  name: string
  type: SourceType
  /** SQLite file of this source, relative to userData. */
  dbFile: string
  createdAt: number
  xtream?: StoredXtream
  m3u?: StoredM3u
}

interface RegistryFile {
  version: 1
  activeId: string | null
  sources: StoredSource[]
}

/** Decrypted M3U configuration (main process only). */
export interface M3uConfig {
  inputKind: M3uInputKind
  /** HTTP(S) URL (inputKind 'url') or local file path (inputKind 'file'). */
  location: string
  epgUrl: string | null
}

let cache: RegistryFile | null = null

function userDir(): string {
  return app.getPath('userData')
}

function registryPath(): string {
  return join(userDir(), REGISTRY_FILE)
}

/** Test hook: forget the in-memory copy (the file is the source of truth). */
export function __resetRegistryCache(): void {
  cache = null
}

function readJson<T>(path: string): T | null {
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as T
  } catch {
    return null
  }
}

function load(): RegistryFile {
  if (cache) return cache
  const raw = readJson<RegistryFile>(registryPath())
  cache =
    raw && Array.isArray(raw.sources)
      ? { version: 1, activeId: raw.activeId ?? null, sources: raw.sources }
      : { version: 1, activeId: null, sources: [] }
  return cache
}

/** Atomic write (tmp + rename), owner-only permissions. */
function save(next: RegistryFile): void {
  const p = registryPath()
  const tmp = `${p}.tmp`
  writeFileSync(tmp, JSON.stringify(next), { encoding: 'utf-8', mode: 0o600 })
  renameSync(tmp, p)
  cache = next
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function newId(): string {
  return randomBytes(6).toString('hex')
}

function encrypt(plain: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('OS encryption (safeStorage) is not available on this system.')
  }
  return safeStorage.encryptString(plain).toString('base64')
}

function decrypt(blob: string): string {
  return safeStorage.decryptString(Buffer.from(blob, 'base64'))
}

/** Host name of a URL (display name default), or null. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname || null
  } catch {
    return null
  }
}

function defaultName(type: SourceType, s: Pick<StoredSource, 'xtream' | 'm3u'>, n: number): string {
  let name: string | null = null
  if (type === 'xtream' && s.xtream) name = hostOf(s.xtream.baseUrl)
  if (type === 'm3u' && s.m3u) {
    name =
      s.m3u.inputKind === 'file'
        ? basename(s.m3u.locationPlain ?? '', extname(s.m3u.locationPlain ?? '')) || null
        : hostOf(s.m3u.displayLocation)
  }
  return (name ?? `Source ${n}`).slice(0, SOURCE_NAME_MAX)
}

function cleanName(raw: string | undefined): string | null {
  const v = raw?.trim().replace(/\s+/g, ' ')
  return v ? v.slice(0, SOURCE_NAME_MAX) : null
}

// ------------------------------------------------------------- secret codecs

function encodeXtream(input: XtreamSourceInput, prev?: StoredXtream): StoredXtream {
  const password = input.password
  let passwordEnc: string
  if (password) passwordEnc = encrypt(password)
  else if (prev) passwordEnc = prev.passwordEnc
  else throw new Error('Mot de passe requis.')
  return {
    baseUrl: normalizeBaseUrl(input.baseUrl),
    username: input.username.trim(),
    passwordEnc
  }
}

function encodeM3u(input: M3uSourceInput, prev?: StoredM3u): StoredM3u {
  const sameKind = prev?.inputKind === input.inputKind
  const loc = input.location?.trim() ?? ''
  const out: StoredM3u = { inputKind: input.inputKind, displayLocation: '' }
  if (loc) {
    if (input.inputKind === 'url') {
      out.locationEnc = encrypt(loc)
      out.displayLocation = maskUrlForDisplay(loc)
    } else {
      out.locationPlain = loc
      out.displayLocation = loc
    }
  } else if (sameKind && prev) {
    out.locationEnc = prev.locationEnc
    out.locationPlain = prev.locationPlain
    out.displayLocation = prev.displayLocation
  } else {
    throw new Error(
      input.inputKind === 'url' ? 'URL de la playlist M3U requise.' : 'Fichier M3U requis.'
    )
  }
  if (input.epgUrl === undefined) {
    out.epgUrlEnc = prev?.epgUrlEnc ?? null
    out.displayEpgUrl = prev?.displayEpgUrl ?? null
  } else {
    const epg = input.epgUrl?.trim() ?? ''
    out.epgUrlEnc = epg ? encrypt(epg) : null
    out.displayEpgUrl = epg ? maskUrlForDisplay(epg) : null
  }
  return out
}

/** Decrypt a source's Xtream credentials (main process only). */
export function decryptXtream(s: StoredSource | null | undefined): XtreamCredentials | null {
  if (!s || s.type !== 'xtream' || !s.xtream) return null
  try {
    return {
      baseUrl: s.xtream.baseUrl,
      username: s.xtream.username,
      password: decrypt(s.xtream.passwordEnc)
    }
  } catch {
    return null
  }
}

/** Decrypt a source's M3U configuration (main process only). */
export function decryptM3u(s: StoredSource | null | undefined): M3uConfig | null {
  const m = s?.type === 'm3u' ? s.m3u : undefined
  if (!m) return null
  try {
    let location: string
    if (m.inputKind === 'url') {
      if (!m.locationEnc) return null
      location = decrypt(m.locationEnc)
    } else {
      if (!m.locationPlain) return null
      location = m.locationPlain
    }
    return { inputKind: m.inputKind, location, epgUrl: m.epgUrlEnc ? decrypt(m.epgUrlEnc) : null }
  } catch {
    return null
  }
}

/** Non-secret view of a source, safe for the renderer. */
export function summarize(s: StoredSource): IptvSourceSummary {
  return {
    id: s.id,
    name: s.name,
    type: s.type,
    displayLocation:
      s.type === 'xtream' ? (s.xtream?.baseUrl ?? null) : (s.m3u?.displayLocation ?? null),
    username: s.type === 'xtream' ? (s.xtream?.username ?? null) : null,
    m3uInputKind: s.type === 'm3u' ? (s.m3u?.inputKind ?? null) : null,
    displayEpgUrl: s.type === 'm3u' ? (s.m3u?.displayEpgUrl ?? null) : null,
    createdAt: s.createdAt
  }
}

// --------------------------------------------------------------- queries

export function listSources(): StoredSource[] {
  return load().sources
}

export function getSource(id: string): StoredSource | null {
  return load().sources.find((s) => s.id === id) ?? null
}

export function getActiveId(): string | null {
  return load().activeId
}

export function getActiveSource(): StoredSource | null {
  const id = load().activeId
  return id ? getSource(id) : null
}

/**
 * Usernames / passwords / URL tokens of every stored source: the phone remote
 * server refuses to proxy a URL that embeds one of them.
 */
export function allSecretTokens(): string[] {
  const tokens: string[] = []
  for (const s of load().sources) {
    const x = decryptXtream(s)
    if (x) tokens.push(x.username, x.password)
    const m = decryptM3u(s)
    if (m && m.inputKind === 'url') {
      try {
        const u = new URL(m.location)
        if (u.username) tokens.push(decodeURIComponent(u.username))
        if (u.password) tokens.push(decodeURIComponent(u.password))
        for (const [k, v] of u.searchParams.entries()) {
          if (/^(?:username|user|password|pass|token|key|auth|secret)$/i.test(k) && v.length >= 3) {
            tokens.push(v)
          }
        }
      } catch {
        // unparseable URL: nothing to extract
      }
    }
  }
  return tokens.filter((t) => t.length > 0)
}

// ------------------------------------------------------------- mutations

export interface NewSourceInput {
  name?: string
  type: SourceType
  xtream?: XtreamSourceInput
  m3u?: M3uSourceInput
}

/**
 * Pick the SQLite file of a new source: the historical `tv2026.db` while no
 * other source uses it (it is also the placeholder opened when no source
 * exists), else a dedicated `sources/<id>.db`.
 */
function pickDbFile(id: string, sources: StoredSource[]): string {
  return sources.some((s) => s.dbFile === LEGACY_DB_FILE)
    ? join('sources', `${id}.db`)
    : LEGACY_DB_FILE
}

/** Encrypt and append a source. The first source becomes the active one. */
export function createSource(input: NewSourceInput): StoredSource {
  const reg = load()
  const id = newId()
  const secrets: Pick<StoredSource, 'xtream' | 'm3u'> = {}
  if (input.type === 'xtream') {
    if (!input.xtream) throw new Error('Identifiants Xtream requis.')
    secrets.xtream = encodeXtream(input.xtream)
  } else {
    if (!input.m3u) throw new Error('Configuration M3U requise.')
    secrets.m3u = encodeM3u(input.m3u)
  }
  const source: StoredSource = {
    id,
    name: cleanName(input.name) ?? defaultName(input.type, secrets, reg.sources.length + 1),
    type: input.type,
    dbFile: pickDbFile(id, reg.sources),
    createdAt: Date.now(),
    ...secrets
  }
  save({
    ...reg,
    activeId: reg.activeId ?? id,
    sources: [...reg.sources, source]
  })
  return source
}

/**
 * Rename and/or edit the connection of a source (type is fixed). Returns
 * whether the connection details changed (caches to invalidate).
 */
export function updateSource(
  id: string,
  patch: { name?: string; xtream?: XtreamSourceInput; m3u?: M3uSourceInput }
): { source: StoredSource; connectionChanged: boolean } {
  const reg = load()
  const prev = reg.sources.find((s) => s.id === id)
  if (!prev) throw new Error('Source introuvable.')
  const next: StoredSource = { ...prev }
  if (patch.name !== undefined) {
    const n = cleanName(patch.name)
    if (!n) throw new Error('Le nom de la source ne peut pas être vide.')
    next.name = n
  }
  let connectionChanged = false
  if (patch.xtream) {
    if (prev.type !== 'xtream') throw new Error('Cette source n’est pas une source Xtream.')
    next.xtream = encodeXtream(patch.xtream, prev.xtream)
    connectionChanged =
      next.xtream.baseUrl !== prev.xtream?.baseUrl ||
      next.xtream.username !== prev.xtream?.username ||
      Boolean(patch.xtream.password)
  }
  if (patch.m3u) {
    if (prev.type !== 'm3u') throw new Error('Cette source n’est pas une playlist M3U.')
    next.m3u = encodeM3u(patch.m3u, prev.m3u)
    connectionChanged = true
  }
  save({ ...reg, sources: reg.sources.map((s) => (s.id === id ? next : s)) })
  return { source: next, connectionChanged }
}

/** Remove a source from the registry (its DB file is handled by the caller). */
export function deleteSource(id: string): StoredSource {
  const reg = load()
  const prev = reg.sources.find((s) => s.id === id)
  if (!prev) throw new Error('Source introuvable.')
  save({
    ...reg,
    activeId: reg.activeId === id ? null : reg.activeId,
    sources: reg.sources.filter((s) => s.id !== id)
  })
  return prev
}

export function setActiveId(id: string | null): void {
  const reg = load()
  if (id !== null && !reg.sources.some((s) => s.id === id)) throw new Error('Source introuvable.')
  save({ ...reg, activeId: id })
}

// ------------------------------------------------------------- migration

/**
 * One-time migration from the single-source layout (`credentials.json` and/or
 * `m3u.json`) to the registry. Encrypted blobs are moved as-is (no decryption
 * needed). The source matching the former active mode comes first, becomes
 * active and adopts `tv2026.db` (its catalogue, history, favorites, downloads).
 * Legacy files are removed once the registry is safely written.
 *
 * @returns null when a registry already exists (nothing done).
 */
export function migrateLegacySources(legacyType: SourceType): { activeId: string | null } | null {
  if (existsSync(registryPath())) return null
  const dir = userDir()
  const xtream = readJson<StoredXtream>(join(dir, LEGACY_CREDS_FILE))
  const m3u = readJson<StoredM3u>(join(dir, LEGACY_M3U_FILE))
  const sources: StoredSource[] = []
  const order: SourceType[] = legacyType === 'm3u' ? ['m3u', 'xtream'] : ['xtream', 'm3u']
  for (const type of order) {
    const secrets: Pick<StoredSource, 'xtream' | 'm3u'> =
      type === 'xtream' ? (xtream?.passwordEnc ? { xtream } : {}) : m3u?.inputKind ? { m3u } : {}
    if (!secrets.xtream && !secrets.m3u) continue
    const id = newId()
    sources.push({
      id,
      name: defaultName(type, secrets, sources.length + 1),
      type,
      dbFile: sources.length === 0 ? LEGACY_DB_FILE : join('sources', `${id}.db`),
      createdAt: Date.now(),
      ...secrets
    })
  }
  const activeId = sources[0]?.id ?? null
  save({ version: 1, activeId, sources })
  for (const f of [LEGACY_CREDS_FILE, LEGACY_M3U_FILE]) {
    const p = join(dir, f)
    if (existsSync(p)) rmSync(p)
  }
  return { activeId }
}
