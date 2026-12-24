/**
 * Le programme en cours des chaînes à l'écran. Le PC ne répond parfois qu'en
 * partie : on redemande les manquantes, de plus en plus espacé, et seulement tant
 * que leur ligne est visible et la page au premier plan. Un programme fini
 * s'efface et on demande le suivant.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { LiveNowItem, LiveNowResponse } from '@shared/types/phoneApi'
import { api } from './api'
import { phoneStore } from './store'

export interface ChannelRef {
  id: number
  sourceId?: string
}

export const channelKey = ({ id, sourceId }: ChannelRef): string => `${sourceId ?? ''}:${id}`

/** Ce que le serveur accepte en une demande. */
const MAX_CHANNELS = 20
/** Le temps qu'un défilement s'arrête. */
const SETTLE_MS = 200
/** Après chaque réponse sans le programme ; le dernier se répète. */
const RETRY_MS = [3_000, 10_000, 30_000, 60_000, 300_000]

type Load = (keys: string[], signal: AbortSignal) => Promise<Map<string, LiveNowItem>>

export function createProgrammes({ load, isHidden }: { load: Load; isHidden: () => boolean }) {
  const listeners = new Set<() => void>()
  /** Les programmes connus, gardés d'une page à l'autre. */
  let known: ReadonlyMap<string, LiveNowItem> = new Map()
  /** Les chaînes sans réponse : combien de fois, et quand redemander. */
  const missing = new Map<string, { tries: number; at: number }>()

  const ended = (item: LiveNowItem): boolean => item.endSecs * 1000 <= Date.now()

  function update(change: (next: Map<string, LiveNowItem>) => void): void {
    const next = new Map(known)
    change(next)
    const same = next.size === known.size && [...next].every(([k, v]) => known.get(k) === v)
    if (same) return
    known = next
    listeners.forEach((listener) => listener())
  }

  const prune = (): void =>
    update((next) => next.forEach((item, key) => ended(item) && next.delete(key)))

  /** Les chaînes d'un écran : `want` dit lesquelles sont visibles. */
  function watch() {
    let wanted: string[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    let request: AbortController | null = null
    let stopped = false
    // En revenant sur une page : ce qui a fini depuis s'efface tout de suite.
    prune()

    const schedule = (delay: number): void => {
      clearTimeout(timer)
      timer = setTimeout(tick, delay)
    }

    /** La prochaine chose à faire : une chaîne à redemander, ou un programme qui finit. */
    function later(): void {
      const times = wanted.map((key) => {
        const item = known.get(key)
        return item ? item.endSecs * 1000 : (missing.get(key)?.at ?? Date.now())
      })
      if (times.length) schedule(Math.max(SETTLE_MS, Math.min(...times) - Date.now()))
    }

    function tick(): void {
      if (stopped || isHidden()) return
      prune()
      if (request) return
      const now = Date.now()
      const due = wanted
        .filter((key) => !known.has(key) && (missing.get(key)?.at ?? 0) <= now)
        .slice(0, MAX_CHANNELS)
      if (!due.length) return later()
      const controller = new AbortController()
      request = controller
      void load(due, controller.signal)
        .catch(() => new Map<string, LiveNowItem>())
        .then((found) => {
          if (controller.signal.aborted) return
          request = null
          update((next) => {
            for (const key of due) {
              const item = found.get(key)
              if (item && !ended(item)) {
                next.set(key, item)
                missing.delete(key)
              } else {
                const tries = (missing.get(key)?.tries ?? 0) + 1
                const wait = RETRY_MS[Math.min(tries, RETRY_MS.length) - 1]!
                missing.set(key, { tries, at: Date.now() + wait })
              }
            }
          })
          // Le reste de l'écran tout de suite, le reste du temps à son heure.
          tick()
        })
    }

    const halt = (): void => {
      clearTimeout(timer)
      request?.abort()
      request = null
    }

    return {
      want(keys: readonly string[]): void {
        wanted = [...keys]
        if (!stopped) schedule(SETTLE_MS)
      },
      /** La page est cachée ou revient. */
      wake(): void {
        if (stopped) return
        if (isHidden()) halt()
        else tick()
      },
      stop(): void {
        stopped = true
        halt()
      }
    }
  }

  return {
    get: () => known,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    watch
  }
}

async function loadFromPc(keys: string[], signal: AbortSignal) {
  // Une chaîne sans source est de la source principale.
  const master = phoneStore.get().server?.connections.find((c) => c.isMaster)?.id
  const asked = new Map<string, string>()
  for (const key of keys) {
    const ref = key.startsWith(':') ? master && master + key : key
    if (ref) asked.set(ref, key)
  }
  if (!asked.size) return new Map<string, LiveNowItem>()
  const { items } = await api.get<LiveNowResponse>(
    '/api/live/now',
    { ch: [...asked.keys()] },
    { signal }
  )
  return new Map(
    items.flatMap((item): [string, LiveNowItem][] => {
      const key = asked.get(channelKey(item))
      return key === undefined ? [] : [[key, item]]
    })
  )
}

const programmes = createProgrammes({ load: loadFromPc, isHidden: () => document.hidden })

/** Par `channelKey`, le programme en cours des chaînes `refs`, celles à l'écran. */
export function useLiveNow(refs: ChannelRef[]): ReadonlyMap<string, LiveNowItem> {
  const [watcher, setWatcher] = useState<ReturnType<typeof programmes.watch> | null>(null)
  const wanted = refs.map(channelKey).join('\n')

  useEffect(() => {
    const next = programmes.watch()
    const wake = (): void => next.wake()
    document.addEventListener('visibilitychange', wake)
    setWatcher(next)
    return () => {
      document.removeEventListener('visibilitychange', wake)
      next.stop()
    }
  }, [])

  useEffect(() => watcher?.want(wanted ? wanted.split('\n') : []), [watcher, wanted])

  return useSyncExternalStore(programmes.subscribe, programmes.get, programmes.get)
}

/**
 * Les chaînes visibles sous l'élément qui reçoit la référence : ses descendants
 * marqués `data-ch`, dans la partie affichée de la page.
 */
export function useVisibleChannels(): [(el: HTMLElement | null) => void, ChannelRef[]] {
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const [keys, setKeys] = useState('')

  useEffect(() => {
    if (!root) return
    const shown = new Set<Element>()
    const publish = (): void => {
      shown.forEach((el) => !el.isConnected && shown.delete(el))
      setKeys([...shown].map((el) => el.getAttribute('data-ch')).join('\n'))
    }
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) shown.add(target)
          else shown.delete(target)
        }
        publish()
      },
      { root: root.closest('main') }
    )
    const observe = (): void => root.querySelectorAll('[data-ch]').forEach((el) => seen.observe(el))
    // Des lignes arrivent et partent avec le défilement d'une longue liste.
    const changed = new MutationObserver(() => {
      observe()
      publish()
    })
    changed.observe(root, { childList: true, subtree: true })
    observe()
    return () => {
      seen.disconnect()
      changed.disconnect()
      setKeys('')
    }
  }, [root])

  const refs = useMemo(
    () =>
      keys
        ? keys.split('\n').map((key) => {
            const cut = key.lastIndexOf(':')
            return { sourceId: key.slice(0, cut) || undefined, id: Number(key.slice(cut + 1)) }
          })
        : [],
    [keys]
  )
  return [useCallback((el: HTMLElement | null) => setRoot(el), []), refs]
}
