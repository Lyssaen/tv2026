/**
 * IPTV sources in the renderer: the list + active source (kept in sync with
 * `event:sources:changed`), and the switch flow shared by the sidebar switcher
 * and Réglages › Connexion.
 *
 * Everything below the provider is keyed by the active source id: a switch
 * remounts the screens and data providers, so every catalogue, favorite and
 * progress list is reloaded from the new source.
 */

import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { setFocus } from '@noriginmedia/norigin-spatial-navigation'
import type { IptvSourceSummary, SourcesState, SourceType } from '@shared/index'
import { Button, LoadingState } from '../components/ui'
import { api, describeError, unwrap } from './ipc'
import { FocusZone, useBackHandler, useReturnFocus } from './remote/focus'
import { useToast } from './toast'

export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  xtream: 'Xtream Codes',
  m3u: 'Playlist M3U'
}

/**
 * Screen to show once the app remounts on the new source (null: Accueil). Set
 * by each switch; read without clearing (StrictMode runs initializers twice).
 */
let routeAfterSwitch: string | null = null

export function getRouteAfterSwitch(): string | null {
  return routeAfterSwitch
}

interface SourcesContextValue {
  state: SourcesState
  active: IptvSourceSummary | null
  /** Id being switched to, while the switch runs. */
  switchingTo: string | null
  /**
   * Switch to `id`. If a playback / download holds the connection, the user is
   * asked first. `returnTo`: screen to reopen after the reload.
   */
  activate: (id: string, opts?: { returnTo?: string }) => void
  /** Apply a state returned by a sources call (add / edit / delete). */
  apply: (state: SourcesState) => void
}

const SourcesContext = createContext<SourcesContextValue | null>(null)

interface PendingSwitch {
  id: string
  busy: 'download' | 'playback'
  returnTo?: string
}

export function SourcesProvider({ children }: { children: ReactNode }): ReactElement {
  const toast = useToast()
  const [state, setState] = useState<SourcesState | null>(null)
  const [switchingTo, setSwitchingTo] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingSwitch | null>(null)
  const busyRef = useRef(false)

  useEffect(() => {
    let alive = true
    void api()
      .sources.list()
      .then((r) => {
        if (alive && r.ok) setState(r.data)
      })
    const off = api().sources.onChanged((s) => setState(s))
    return () => {
      alive = false
      off()
    }
  }, [])

  const run = useCallback(
    async (id: string, force: boolean, returnTo?: string) => {
      if (busyRef.current) return
      busyRef.current = true
      setSwitchingTo(id)
      try {
        const res = unwrap(await api().sources.activate({ id, force }))
        if (!res.switched) {
          setPending({ id, busy: res.busy, ...(returnTo ? { returnTo } : {}) })
          return
        }
        const name = res.state.sources.find((s) => s.id === id)?.name ?? 'Source'
        routeAfterSwitch = returnTo ?? null
        setState(res.state)
        toast.show(`Source active : ${name}`, 'success')
      } catch (e) {
        toast.show(describeError(e), 'error')
      } finally {
        busyRef.current = false
        setSwitchingTo(null)
      }
    },
    [toast]
  )

  const activate = useCallback(
    (id: string, opts?: { returnTo?: string }) => {
      if (state?.activeId === id) return
      void run(id, false, opts?.returnTo)
    },
    [run, state?.activeId]
  )

  const value = useMemo<SourcesContextValue | null>(
    () =>
      state
        ? {
            state,
            active: state.sources.find((s) => s.id === state.activeId) ?? null,
            switchingTo,
            activate,
            apply: setState
          }
        : null,
    [state, switchingTo, activate]
  )

  if (!value) {
    return (
      <div className="flex h-full items-center justify-center bg-surface">
        <LoadingState label="Initialisation…" />
      </div>
    )
  }

  return (
    <SourcesContext.Provider value={value}>
      {/* A new active source remounts everything below: screens reload. */}
      <Fragment key={value.state.activeId ?? 'none'}>{children}</Fragment>
      {pending && (
        <SwitchConfirmDialog
          busy={pending.busy}
          targetName={value.state.sources.find((s) => s.id === pending.id)?.name ?? 'cette source'}
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const p = pending
            setPending(null)
            void run(p.id, true, p.returnTo)
          }}
        />
      )}
    </SourcesContext.Provider>
  )
}

export function useSources(): SourcesContextValue {
  const ctx = useContext(SourcesContext)
  if (!ctx) throw new Error('useSources must be used inside <SourcesProvider>')
  return ctx
}

/** The connection is busy: confirm before stopping / pausing it. « Annuler » is selected. */
function SwitchConfirmDialog({
  busy,
  targetName,
  onCancel,
  onConfirm
}: {
  busy: 'download' | 'playback'
  targetName: string
  onCancel: () => void
  onConfirm: () => void
}): ReactElement {
  useReturnFocus()
  useBackHandler(onCancel)
  useEffect(() => {
    setFocus('source-switch-cancel')
  }, [])
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-switch-title"
    >
      <FocusZone
        focusKey="source-switch-dialog"
        boundary
        className="fade-in w-full max-w-md rounded-2xl border border-white/10 bg-surface-raised p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="source-switch-title" className="text-lg font-semibold text-white">
          Passer sur « {targetName} » ?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-gray-300">
          {busy === 'playback'
            ? 'Une lecture utilise la connexion au fournisseur : elle sera arrêtée.'
            : 'Un téléchargement utilise la connexion au fournisseur : il sera mis en pause. Tu pourras le reprendre depuis Téléchargements en revenant sur cette source.'}
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <Button focusKey="source-switch-cancel" variant="ghost" onClick={onCancel}>
            Annuler
          </Button>
          <Button focusKey="source-switch-confirm" variant="primary" onClick={onConfirm}>
            Changer de source
          </Button>
        </div>
      </FocusZone>
    </div>
  )
}
