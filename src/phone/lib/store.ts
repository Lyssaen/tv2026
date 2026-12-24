/** L'état de la page, hors de React pour que la connexion et les actions l'écrivent. */
import { useState, useSyncExternalStore } from 'react'
import type { PlayerStatus } from '@shared/types/player'
import type { PhoneState, RefreshState, TvStatus } from '@shared/types/phoneApi'
import { api } from './api'
import {
  activeScreens,
  browserStorage,
  readTarget,
  targetAfterTvOnline,
  type Screen,
  type Target
} from './target'

const TOAST_MS = 2800

export interface PendingLaunch {
  screen: Screen
  title: string
  /** `Date.now()` au-delà duquel on n'attend plus l'écran. */
  until: number
}

export interface PhoneStoreState {
  connected: boolean
  /** La dernière réponse de `/api/state`, `player`, `tizen` et `refresh` suivant le direct. */
  server: PhoneState | null
  tv: TvStatus | null
  player: PlayerStatus | null
  refresh: RefreshState | null
  target: Target
  sourceScope: string
  pending: PendingLaunch | null
  toast: string | null
}

export function initialState(): PhoneStoreState {
  return {
    connected: true,
    server: null,
    tv: null,
    player: null,
    refresh: null,
    target: readTarget(browserStorage, Date.now()),
    sourceScope: 'master',
    pending: null,
    toast: null
  }
}

let state = initialState()
const listeners = new Set<() => void>()
let toastTimer: ReturnType<typeof setTimeout> | undefined
let pendingTimer: ReturnType<typeof setTimeout> | undefined

export const phoneStore = {
  get: (): PhoneStoreState => state,
  /** `toast` s'efface seul après 2,8 s ; `pending` à son échéance. */
  set(patch: Partial<PhoneStoreState>): void {
    if ('toast' in patch) {
      clearTimeout(toastTimer)
      if (patch.toast) toastTimer = setTimeout(() => phoneStore.set({ toast: null }), TOAST_MS)
    }
    if ('pending' in patch) {
      clearTimeout(pendingTimer)
      if (patch.pending) {
        pendingTimer = setTimeout(
          () => phoneStore.set({ pending: null }),
          patch.pending.until - Date.now()
        )
      }
    }
    const keys = Object.keys(patch) as (keyof PhoneStoreState)[]
    if (keys.every((key) => Object.is(patch[key], state[key]))) return
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
}

/** Retire « Lancement… » dès que l'écran visé lit. */
function settlePending(): void {
  const { pending } = state
  if (pending && (activeScreens(state) as Screen[]).includes(pending.screen)) {
    phoneStore.set({ pending: null })
  }
}

/** Compte les nouvelles du direct : une lecture partie avant ne les écrase pas. */
const liveCount = { player: 0, tv: 0, refresh: 0 }

/** `server` reste d'accord avec le champ que le direct vient de changer. */
function mirror(patch: Partial<PhoneState>): PhoneState | null {
  return state.server && { ...state.server, ...patch }
}

export function applyPlayer(player: PlayerStatus): void {
  liveCount.player++
  phoneStore.set({ player, server: mirror({ player }) })
  settlePending()
}

export function applyTv(tv: TvStatus): void {
  liveCount.tv++
  phoneStore.set({
    tv,
    server: mirror({ tizen: tv }),
    target: targetAfterTvOnline(state.target, Boolean(state.tv?.online), tv.online)
  })
  settlePending()
}

/** La fin d'une mise à jour des catalogues suivie à l'écran est annoncée. */
export function applyRefresh(refresh: RefreshState): void {
  liveCount.refresh++
  const ended = Boolean(state.refresh?.running) && !refresh.running
  phoneStore.set({ refresh, server: mirror({ refresh }) })
  const message = refresh.summary || refresh.error
  if (ended && message) phoneStore.set({ toast: message })
}

/** Range une réponse de `/api/state`, sauf ce que le direct a changé depuis son départ. */
function applyState(snapshot: PhoneState, sentAt: typeof liveCount): void {
  const { connections, defaultSourceScope } = snapshot
  let sourceScope = state.sourceScope
  if (!state.server) {
    sourceScope = defaultSourceScope === 'mix' ? 'mix' : 'master'
  } else if (
    sourceScope !== 'master' &&
    sourceScope !== 'mix' &&
    !connections.some((c) => c.id === sourceScope)
  ) {
    sourceScope = 'master'
  }
  const newer = <T>(key: keyof typeof liveCount, live: T | null, read: T): T =>
    liveCount[key] === sentAt[key] ? read : (live ?? read)
  const player = newer('player', state.player, snapshot.player)
  const tv = newer('tv', state.tv, snapshot.tizen)
  const refresh = newer('refresh', state.refresh, snapshot.refresh)
  phoneStore.set({
    connected: true,
    // Le dernier titre lancé sur le PC reste connu après son arrêt.
    server: {
      ...snapshot,
      player,
      tizen: tv,
      refresh,
      pcPayload: snapshot.pcPayload ?? state.server?.pcPayload ?? null
    },
    player,
    tv,
    refresh,
    target: targetAfterTvOnline(state.target, Boolean(state.tv?.online), tv.online),
    sourceScope
  })
  settlePending()
}

async function readState(): Promise<void> {
  const sentAt = { ...liveCount }
  let snapshot: PhoneState
  try {
    snapshot = await api.get<PhoneState>('/api/state')
  } catch (e) {
    phoneStore.set({ toast: (e as Error).message })
    return
  }
  applyState(snapshot, sentAt)
}

let loading: Promise<void> | null = null
let stale = false

/**
 * Relit `/api/state`. Demandé pendant une lecture, il en relance une ensuite :
 * la promesse rendue n'aboutit qu'après elle.
 */
export function loadState(): Promise<void> {
  if (loading) {
    stale = true
    return loading
  }
  loading = (async () => {
    try {
      do {
        stale = false
        await readState()
      } while (stale)
    } finally {
      loading = null
    }
  })()
  return loading
}

/** Égalité de contenu des objets et tableaux simples ; `Object.is` pour le reste. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const proto = Object.getPrototypeOf(a)
  if (proto !== Object.getPrototypeOf(b)) return false
  if (proto !== Object.prototype && proto !== Array.prototype) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])
    )
  )
}

/** Un sélecteur qui rend la valeur précédente tant que son contenu ne change pas. */
export function createSelection<S>(): <T>(state: S, selector: (state: S) => T) => T {
  let previous: { value: unknown } | null = null
  return <T>(current: S, selector: (state: S) => T): T => {
    const value = selector(current)
    if (previous && same(previous.value, value)) return previous.value as T
    previous = { value }
    return value
  }
}

/**
 * La valeur choisie dans l'état. Le sélecteur peut rendre un objet neuf
 * (tableaux et objets simples, pas de `Map` ni de `Set`).
 */
export function usePhone<T>(selector: (state: PhoneStoreState) => T): T {
  const [select] = useState(() => createSelection<PhoneStoreState>())
  const snapshot = (): T => select(state, selector)
  return useSyncExternalStore(phoneStore.subscribe, snapshot, snapshot)
}

/** Le message à afficher. Pour en montrer un : `phoneStore.set({ toast })`. */
export function useToast(): string | null {
  return usePhone((s) => s.toast)
}
