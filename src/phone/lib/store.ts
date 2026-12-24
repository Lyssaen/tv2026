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
  /**
   * La dernière réponse de `/api/state`. Ses champs `player`, `tizen` et
   * `refresh` vieillissent : lire `player`, `tv` et `refresh` ci-dessous.
   */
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

export function applyPlayer(player: PlayerStatus): void {
  phoneStore.set({ player })
  settlePending()
}

export function applyTv(tv: TvStatus): void {
  phoneStore.set({
    tv,
    target: targetAfterTvOnline(state.target, Boolean(state.tv?.online), tv.online)
  })
  settlePending()
}

/** La fin d'une mise à jour des catalogues suivie à l'écran est annoncée. */
export function applyRefresh(refresh: RefreshState): void {
  const ended = Boolean(state.refresh?.running) && !refresh.running
  phoneStore.set({ refresh })
  const message = refresh.summary || refresh.error
  if (ended && message) phoneStore.set({ toast: message })
}

function applyState(server: PhoneState): void {
  const { connections, defaultSourceScope } = server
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
  phoneStore.set({
    // Le dernier titre lancé sur le PC reste connu après son arrêt.
    server: { ...server, pcPayload: server.pcPayload ?? state.server?.pcPayload ?? null },
    refresh: server.refresh,
    sourceScope
  })
  applyPlayer(server.player)
  applyTv(server.tizen)
}

let loading: Promise<void> | null = null

/** Relit `/api/state`. Les demandes simultanées partagent la même lecture. */
export function loadState(): Promise<void> {
  loading ??= api
    .get<PhoneState>('/api/state')
    .then(applyState)
    .catch((e: unknown) => phoneStore.set({ toast: (e as Error).message }))
    .finally(() => {
      loading = null
    })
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
