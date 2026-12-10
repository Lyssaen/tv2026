import { useCallback, useMemo, useState, type ReactElement } from 'react'
import type { DownloadItem, SeriesStream, VodStream } from '@shared/index'
import { useDownloads } from '../../lib/downloads'
import { useConnectionBusy } from '../../lib/connectionLock'
import { remoteActivityDeviceLabel, useRemoteServerStatus } from '../../lib/remoteStatus'
import { api, describeError, unwrap } from '../../lib/ipc'
import { useToast } from '../../lib/toast'
import {
  Button,
  LoadingState,
  EmptyState,
  ErrorState,
  IconQueue,
  IconRefresh
} from '../../components/ui'
import { DownloadRow } from './DownloadRow'
import { PlaybackPauseBanner } from './PlaybackPauseBanner'

const ACTIVE: ReadonlySet<DownloadItem['status']> = new Set([
  'queued',
  'downloading',
  'retrying',
  'paused'
])
const DONE: ReadonlySet<DownloadItem['status']> = new Set(['completed', 'failed', 'canceled'])

export function DownloadsScreen({
  onOpenMovie,
  onOpenSeries
}: {
  onOpenMovie: (stream: VodStream) => void
  onOpenSeries: (series: SeriesStream) => void
}): ReactElement {
  const dl = useDownloads()
  const busy = useConnectionBusy()
  const remoteStatus = useRemoteServerStatus()
  const remoteStreaming = useMemo(
    () => remoteStatus?.activities.find((a) => !a.local) ?? null,
    [remoteStatus?.activities]
  )
  const toast = useToast()
  const [actionError, setActionError] = useState<string | null>(null)

  // Click on a title: open the movie page, or the series page for an episode.
  const openSource = useCallback(
    async (item: DownloadItem) => {
      try {
        const source = unwrap(await api().downloads.findSource(item.streamId, item.kind))
        if (source?.kind === 'movie') onOpenMovie(source.stream)
        else if (source?.kind === 'series') onOpenSeries(source.series)
        else
          toast.show(
            item.kind === 'series'
              ? 'Série introuvable dans le catalogue local : ouvrez-la une fois depuis l’onglet Séries.'
              : 'Ce film n’est plus dans le catalogue du fournisseur.',
            'info'
          )
      } catch (e) {
        toast.show(describeError(e), 'error')
      }
    },
    [onOpenMovie, onOpenSeries, toast]
  )

  const active = useMemo(
    () =>
      dl.items
        .filter((it) => ACTIVE.has(it.status))
        .sort((a, b) => a.queuePosition - b.queuePosition),
    [dl.items]
  )
  const history = useMemo(
    () => dl.items.filter((it) => DONE.has(it.status)).sort((a, b) => b.updatedAt - a.updatedAt),
    [dl.items]
  )
  const failedCount = useMemo(
    () => dl.items.filter((it) => it.status === 'failed').length,
    [dl.items]
  )

  const run = useCallback(async (fn: () => Promise<void>) => {
    setActionError(null)
    try {
      await fn()
    } catch (e) {
      setActionError(describeError(e))
    }
  }, [])

  const move = useCallback(
    (id: number, dir: -1 | 1) => {
      const ids = active.map((it) => it.id)
      const idx = ids.indexOf(id)
      const swap = idx + dir
      if (idx < 0 || swap < 0 || swap >= ids.length) return
      const reordered = [...ids]
      const moved = reordered.splice(idx, 1)
      reordered.splice(swap, 0, ...moved)
      void run(() => dl.reorder(reordered))
    },
    [active, dl, run]
  )

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col px-8 py-7 fade-in">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-4xl font-extrabold leading-none text-white">Téléchargements</h1>
          <p className="text-sm text-gray-400">
            Un à la fois : la file partage la connexion du fournisseur avec la lecture.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {failedCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              icon={<IconRefresh size={14} />}
              onClick={() => void run(async () => void (await dl.retryAllFailed()))}
              title="Remettre tous les téléchargements en échec dans la file (chacun reprend là où il s’est arrêté)"
            >
              Tout relancer ({failedCount})
            </Button>
          )}
          {history.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => void run(dl.clearCompleted)}>
              Vider l’historique
            </Button>
          )}
        </div>
      </header>

      <PlaybackPauseBanner
        className="mb-6"
        title={busy.busy && busy.reason === 'playback' ? remoteStreaming?.title : null}
        device={remoteStreaming ? remoteActivityDeviceLabel(remoteStreaming) : null}
      />

      {actionError && (
        <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {actionError}
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
        {dl.loading ? (
          <LoadingState />
        ) : dl.error ? (
          <ErrorState message={dl.error} onRetry={dl.reload} />
        ) : active.length === 0 && history.length === 0 ? (
          <EmptyState
            icon={<IconQueue size={36} />}
            title="Aucun téléchargement"
            description="Ajoutez des films depuis le catalogue pour les retrouver ici."
          />
        ) : (
          <>
            {active.length > 0 && (
              <section className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-[22px] font-extrabold">File d’attente</h2>
                  <span className="text-[13px] text-gray-400">
                    {active.length} élément{active.length > 1 ? 's' : ''} · un à la fois
                  </span>
                </div>
                {active.map((item, i) => (
                  <DownloadRow
                    key={item.id}
                    item={item}
                    live={dl.getLiveProgress(item.id)}
                    busyReason={busy.busy ? busy.reason : null}
                    canMoveUp={i > 0}
                    canMoveDown={i < active.length - 1}
                    onPause={(id) => void run(() => dl.pause(id))}
                    onResume={(id) => void run(() => dl.resume(id))}
                    onCancel={(id) => void run(() => dl.cancel(id))}
                    onMoveUp={(id) => move(id, -1)}
                    onMoveDown={(id) => move(id, 1)}
                    onOpen={(it) => void openSource(it)}
                  />
                ))}
              </section>
            )}

            {history.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="text-[22px] font-extrabold">
                  Historique <span className="text-gray-400">· {history.length}</span>
                </h2>
                {history.map((item) => (
                  <DownloadRow
                    key={item.id}
                    item={item}
                    busyReason={null}
                    canMoveUp={false}
                    canMoveDown={false}
                    onPause={(id) => void run(() => dl.pause(id))}
                    onResume={(id) => void run(() => dl.resume(id))}
                    onCancel={(id) => void run(() => dl.cancel(id))}
                    onMoveUp={() => undefined}
                    onMoveDown={() => undefined}
                    onOpen={(it) => void openSource(it)}
                  />
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
