/** La télécommande : écran piloté, commandes proposées, répétition du pavé. */
import { useSyncExternalStore } from 'react'
import type { PlayerStatus } from '@shared/types/player'
import type { RemoteNavAction } from '@shared/types/remoteServer'
import { api } from './api'
import { nav } from './nav'
import { applyPlayer, phoneStore, usePhone, type PhoneStoreState } from './store'
import { activeScreens, remoteScreen } from './target'

export type NavAction = RemoteNavAction
export type RemoteScreen = 'samsung' | 'pc'

// --- Répétition du pavé ---

const REPEAT_DELAY_MS = 360
const REPEAT_EVERY_MS = 130
/** Appuis gardés pendant qu'une demande est en route. */
const QUEUE_MAX = 3
const REPEATED: ReadonlySet<NavAction> = new Set(['up', 'down', 'left', 'right'])

export interface Repeat {
  /** Envoie l'action, puis répète une flèche tant qu'elle est tenue. */
  down(action: NavAction): void
  up(): void
  /** `up()`, et oublie les appuis en attente : la page ou l'écran a changé. */
  cancel(): void
}

/**
 * Une seule demande en route : une répétition qui arrive entre-temps est perdue,
 * un appui attend son tour. `send` qui échoue arrête tout.
 */
export function createRepeat<Timer>({
  send,
  setTimer,
  clearTimer
}: {
  send: (action: NavAction) => unknown
  setTimer: (run: () => void, ms: number) => Timer
  clearTimer: (timer: Timer) => void
}): Repeat {
  let timer: { id: Timer } | null = null
  let busy = false
  let queue: NavAction[] = []

  const up = (): void => {
    if (timer) clearTimer(timer.id)
    timer = null
  }
  const cancel = (): void => {
    up()
    queue = []
  }
  const run = (action: NavAction): void => {
    const sent = send(action)
    if (!(sent instanceof Promise)) return
    busy = true
    sent.then(
      () => {
        busy = false
        const next = queue.shift()
        if (next) run(next)
      },
      () => {
        busy = false
        cancel()
      }
    )
  }
  const wait = (action: NavAction, ms: number): void => {
    timer = {
      id: setTimer(() => {
        wait(action, REPEAT_EVERY_MS)
        if (!busy) run(action)
      }, ms)
    }
  }

  return {
    down(action) {
      up()
      // La première répétition est armée avant l'envoi, qui peut tout annuler.
      if (REPEATED.has(action)) wait(action, REPEAT_DELAY_MS)
      if (!busy) run(action)
      else if (queue.length < QUEUE_MAX) queue.push(action)
    },
    up,
    cancel
  }
}

/** Les envois d'un curseur : un à la fois, et seule la dernière valeur en attente part. */
export function createLatest<T>(send: (value: T) => Promise<unknown>): (value: T) => void {
  let busy = false
  let waiting: { value: T } | null = null
  const run = (value: T): void => {
    busy = true
    const next = (): void => {
      busy = false
      const after = waiting
      waiting = null
      if (after) run(after.value)
    }
    send(value).then(next, next)
  }
  return (value) => {
    if (busy) waiting = { value }
    else run(value)
  }
}

// --- Commandes proposées ---

/** Ce qu'on sait de la lecture d'un écran. La TV seule dit `live`. */
export interface Playback {
  state: string
  live?: boolean
  durationSecs: number | null
}

export type RemoteAction =
  | 'seekBar'
  | 'toggle'
  /** Sauts en arrière et en avant. */
  | 'skip'
  /** Chaîne précédente et suivante, à la place des sauts. */
  | 'zap'
  | 'stop'
  | 'audio'
  | 'subtitle'
  | 'resync'
  | 'liveSync'
  /** Titre précédent et suivant. */
  | 'episode'
  | 'fullscreen'
  | 'volume'

/** Le PC ne dit pas qu'il est en direct : c'est une lecture sans durée. */
export function playbackKind(screen: RemoteScreen, player: Playback): 'vod' | 'live' | 'unknown' {
  if (screen === 'samsung') return player.live ? 'live' : 'vod'
  if (player.durationSecs) return 'vod'
  return player.state === 'loading' ? 'unknown' : 'live'
}

/** `player` : `null` quand l'écran ne lit rien. */
export function remoteActions(screen: RemoteScreen, player: Playback | null): RemoteAction[] {
  const actions: RemoteAction[] = screen === 'pc' ? ['volume'] : []
  if (!player) return actions
  actions.push('toggle', 'stop', 'audio', 'subtitle')
  const kind = playbackKind(screen, player)
  if (kind === 'vod' && player.durationSecs) actions.push('seekBar')
  if (screen === 'samsung') {
    actions.push('skip', 'resync')
    if (kind === 'live') actions.push('liveSync')
  } else {
    actions.push('fullscreen')
    if (kind === 'vod') actions.push('skip', 'episode')
    if (kind === 'live') actions.push('zap')
  }
  return actions
}

/** En direct (TV seulement), les sauts sont égaux : on revient ou on rattrape. */
export function skipSteps(player: Playback): [number, number] {
  return player.live ? [-30, 30] : [-10, 30]
}

// --- Position demandée ---

const HELD_MS = 8000
/** Écart, en secondes, sous lequel l'écran est considéré arrivé. */
const NEAR_SECS = 3

/**
 * Faut-il encore montrer la position demandée `hold.to`, et non `position`,
 * celle que l'écran annonce ? Oui tant qu'il est ailleurs, pendant 8 s au plus.
 */
export function stillHeld(
  hold: { to: number; at: number },
  position: number,
  now: number
): boolean {
  const elapsed = now - hold.at
  if (elapsed >= HELD_MS) return false
  const behind = position < hold.to - NEAR_SECS
  return behind || position > hold.to + elapsed / 1000 + NEAR_SECS
}

// --- Écran piloté ---

/** Choisi sur la télécommande ; gardé d'une ouverture à l'autre. */
let pilot: RemoteScreen | null = null
const listeners = new Set<() => void>()

export function choosePilot(screen: RemoteScreen | null): void {
  if (screen === pilot) return
  pilot = screen
  listeners.forEach((listener) => listener())
}

/** Le choix fait ici, sinon l'écran qui lit, sinon celui où l'on lance. */
export function drivenScreen(state: PhoneStoreState, chosen = pilot): RemoteScreen {
  if (chosen) return chosen
  const active = activeScreens(state)
  return active.length === 1 ? active[0]! : remoteScreen(state)
}

/**
 * Ce que devient le choix quand l'état change : il suit un écran choisi dans la
 * feuille ouverte depuis la télécommande, tombe quand un écran de lecture est
 * choisi ailleurs, et quand le sien cesse de lire.
 */
export function nextPilot(
  chosen: RemoteScreen | null,
  before: PhoneStoreState,
  after: PhoneStoreState,
  onRemote: boolean
): RemoteScreen | null {
  const { target } = after
  if (target !== before.target && target.explicit) {
    return onRemote && target.screen !== 'phone' ? target.screen : null
  }
  const stopped =
    chosen && activeScreens(before).includes(chosen) && !activeScreens(after).includes(chosen)
  return stopped ? null : chosen
}

let seen = phoneStore.get()
phoneStore.subscribe(() => {
  const before = seen
  seen = phoneStore.get()
  choosePilot(nextPilot(pilot, before, seen, nav.current().route.page === 'remote'))
})

function subscribePilot(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** L'écran que la télécommande affiche, et donc celui qui reçoit ses commandes. */
export function useDrivenScreen(): RemoteScreen {
  const chosen = useSyncExternalStore(
    subscribePilot,
    () => pilot,
    () => pilot
  )
  return usePhone((state) => drivenScreen(state, chosen))
}

// --- Envois ---

/** Court : un ordre du pavé arrivé tard ne vaut plus rien. */
const NAV_TIMEOUT_MS = 4000

/** Une TV hors ligne ou un PC muet n'obéira pas : les boutons se désactivent. */
export function reachable(state: PhoneStoreState, screen: RemoteScreen): boolean {
  return state.connected && (screen === 'pc' || state.tv?.online === true)
}

const say = (error: unknown): void => phoneStore.set({ toast: (error as Error).message })

/** Commande la lecture. Rend `false`, message affiché, si elle est refusée. */
export async function sendPlayer(
  screen: RemoteScreen,
  action: string,
  value?: number
): Promise<boolean> {
  try {
    const { player } = await api.post<{ player?: PlayerStatus }>('/api/player', {
      action,
      target: screen,
      ...(value === undefined ? {} : { value })
    })
    // La TV répond avant d'avoir obéi : son nouvel état arrive par le direct.
    if (player) applyPlayer(player)
    return true
  } catch (e) {
    say(e)
    return false
  }
}

/** Une touche du pavé. Rejette après le message, pour arrêter la répétition. */
export async function sendNav(screen: RemoteScreen, action: NavAction): Promise<void> {
  navigator.vibrate?.(12)
  try {
    await api.post('/api/nav', { action, target: screen }, { timeoutMs: NAV_TIMEOUT_MS })
  } catch (e) {
    say(e)
    throw e
  }
}
