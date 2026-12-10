/**
 * Multiple named IPTV sources (Xtream Codes or M3U playlists). Exactly one is
 * active at a time (single provider connection). Secret parts (passwords,
 * remote playlist / EPG URLs) are encrypted in the main process and NEVER cross
 * IPC: the renderer only sees these non-secret summaries.
 */

import type { M3uInputKind, SourceType } from './settings'

/** Non-secret description of one configured source. */
export interface IptvSourceSummary {
  id: string
  name: string
  type: SourceType
  /** Xtream: base URL. M3U: masked URL (tokens redacted) or local file path. */
  displayLocation: string | null
  /** Xtream only: account name (non-secret). */
  username: string | null
  /** M3U only: remote URL or local file. */
  m3uInputKind: M3uInputKind | null
  /** M3U only: masked explicit XMLTV guide URL, if any. */
  displayEpgUrl: string | null
  /** Epoch ms. */
  createdAt: number
}

export interface SourcesState {
  sources: IptvSourceSummary[]
  /** Active source, or null when none is configured. */
  activeId: string | null
  /** True if OS-level encryption (safeStorage) is available. */
  encryptionAvailable: boolean
  /** Dev build only: no source stored, the repo `.env` Xtream credentials are used. */
  devEnvFallback: boolean
}

/** Xtream fields when editing: an omitted password keeps the stored one. */
export interface XtreamSourceInput {
  baseUrl: string
  username: string
  password?: string
}

/**
 * M3U fields. `location` omitted (same inputKind) keeps the stored playlist;
 * `epgUrl` omitted keeps the stored guide, `null`/'' removes it.
 */
export interface M3uSourceInput {
  inputKind: M3uInputKind
  location?: string
  epgUrl?: string | null
}

export interface AddSourceRequest {
  /** Optional: defaults to the host name (or « Source N »). */
  name?: string
  type: SourceType
  xtream?: XtreamSourceInput
  m3u?: M3uSourceInput
}

export interface UpdateSourceRequest {
  id: string
  name?: string
  xtream?: XtreamSourceInput
  m3u?: M3uSourceInput
}

export interface ActivateSourceRequest {
  id: string
  /** Stop the playback / pause the download holding the connection first. */
  force?: boolean
}

export type ActivateSourceResult =
  | { switched: true; state: SourcesState }
  | { switched: false; busy: 'download' | 'playback'; state: SourcesState }
