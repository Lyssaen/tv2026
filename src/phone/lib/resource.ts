/**
 * Les réponses du PC que montrent les pages, gardées par clé (source + id) : en
 * revenant sur une page, elle s'affiche tout de suite à la même hauteur, puis se
 * relit. Une réponse ne remplit que sa clé, jamais la page d'à côté.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

export interface Resource<T = unknown> {
  data?: T
  /** Seulement tant qu'il n'y a rien à montrer. */
  error?: string
}

const EMPTY: Resource = {}
const cache = new Map<string, Resource>()
const busy = new Set<string>()
const listeners = new Set<() => void>()
const writes = new Set<Promise<unknown>>()
/** Avance à chaque changement fait ici : une lecture partie avant est périmée. */
let version = 0
/** Change avec tout ce qu'affichent les abonnés. */
let revision = 0

function notify(): void {
  revision++
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const peek = <T>(key: string): Resource<T> => (cache.get(key) ?? EMPTY) as Resource<T>

export async function refresh<T>(
  key: string,
  read: () => Promise<T>,
  signal: AbortSignal
): Promise<void> {
  for (;;) {
    await Promise.allSettled([...writes])
    if (signal.aborted) return
    const at = version
    let next: Resource<T>
    try {
      next = { data: await read() }
    } catch (e) {
      const { data } = peek<T>(key)
      next = data === undefined ? { error: (e as Error).message } : { data }
    }
    if (signal.aborted) return
    if (at !== version || writes.size > 0) continue
    cache.set(key, next)
    return notify()
  }
}

/** Change ce qui est déjà lu, sans rien demander. */
export function patch<T>(key: string, change: (data: T) => T): void {
  const { data } = peek<T>(key)
  if (data === undefined) return
  version++
  cache.set(key, { data: change(data) })
  notify()
}

/**
 * Envoie un changement au PC. `optimistic` l'affiche tout de suite et rend de
 * quoi revenir en arrière si le PC refuse.
 */
export async function write<T>(send: () => Promise<T>, optimistic?: () => () => void): Promise<T> {
  const undo = optimistic?.()
  version++
  const sent = send()
  writes.add(sent)
  try {
    return await sent
  } catch (e) {
    undo?.()
    throw e
  } finally {
    version++
    writes.delete(sent)
  }
}

export const isBusy = (key: string): boolean => busy.has(key)

/** Un envoi à la fois par clé, et son état survit à la page. */
export async function busyWhile(key: string, run: () => Promise<unknown>): Promise<void> {
  if (busy.has(key)) return
  busy.add(key)
  notify()
  try {
    await run()
  } finally {
    busy.delete(key)
    notify()
  }
}

/** Redessine à chaque envoi qui commence ou finit ; `isBusy` dit lequel. */
export function useSending(): void {
  useSyncExternalStore(
    subscribe,
    () => revision,
    () => revision
  )
}

/**
 * La réponse de `key`, relue à l'arrivée sur la page, au retour au premier plan
 * et quand `stamp` change.
 */
export function useResource<T>(
  key: string,
  read: (signal: AbortSignal) => Promise<T>,
  stamp: string
): Resource<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const snapshot = (): Resource<T> => peek<T>(key)
  const value = useSyncExternalStore(subscribe, snapshot, snapshot)

  useEffect(() => {
    const retry = (): void => {
      if (!document.hidden) setAttempt((n) => n + 1)
    }
    document.addEventListener('visibilitychange', retry)
    return () => document.removeEventListener('visibilitychange', retry)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(key, () => read(controller.signal), controller.signal)
    return () => controller.abort()
    // `read` ne dépend que de `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stamp, attempt])

  /** Relit. Après un échec, l'attente s'affiche à nouveau. */
  const retry = useCallback(() => {
    if (peek(key).error !== undefined) {
      cache.delete(key)
      notify()
    }
    setAttempt((n) => n + 1)
  }, [key])
  return { ...value, retry }
}
