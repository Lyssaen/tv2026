/**
 * « Pour toi ce soir » beside the channel list: the next programmes of the
 * channels watched lately (progress.recentChannels + the short EPG, cached in
 * main), each with « Me rappeler ». Then « Mes rappels », the next reminders.
 * Hidden when there is nothing to show.
 */
import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { displayName } from '@shared/displayName'
import type { EpgEntry, WatchProgress } from '@shared/index'
import { api } from '../../lib/ipc'
import { useProgress } from '../../lib/progress'
import { useReminders } from '../../lib/reminders'
import { useToast } from '../../lib/toast'
import { formatClockFromEpochSecs } from '../../lib/format'
import { FocusZone } from '../../lib/remote/focus'
import { FocusButton, cn } from '../../components/ui'
import { dayLabel } from './ChannelGuide'

const CHANNELS = 4
const SHOWN = 4
/** Only what starts in the next few hours counts as « ce soir ». */
const HORIZON_SECS = 6 * 3600

interface Pick {
  channel: WatchProgress
  entry: EpgEntry & { startSecs: number; endSecs: number }
}

function when(secs: number): string {
  const day = dayLabel(secs)
  const clock = formatClockFromEpochSecs(secs)
  return day === "Aujourd'hui" ? clock : `${day} ${clock}`
}

export function TonightPanel(): ReactElement | null {
  const { recentChannels } = useProgress()
  const reminders = useReminders()
  const toast = useToast()
  const [picks, setPicks] = useState<Pick[] | null>(null)

  const channels = useMemo(() => recentChannels.slice(0, CHANNELS), [recentChannels])
  const channelsKey = channels.map((c) => c.itemId).join(',')

  useEffect(() => {
    let alive = true
    const now = Date.now() / 1000
    void Promise.all(
      channels.map((channel) =>
        api()
          .live.epg(channel.itemId, 4)
          .then((r) => (r.ok ? r.data : []))
          .catch(() => [] as EpgEntry[])
          .then((list) => {
            const next = list.find(
              (e) =>
                !e.nowPlaying &&
                e.startSecs != null &&
                e.endSecs != null &&
                e.startSecs > now &&
                e.startSecs - now < HORIZON_SECS
            )
            return next ? ({ channel, entry: next } as Pick) : null
          })
      )
    ).then((all) => {
      if (!alive) return
      const found = all.filter((p): p is Pick => p != null)
      found.sort((a, b) => a.entry.startSecs - b.entry.startSecs)
      setPicks(found.slice(0, SHOWN))
    })
    return () => {
      alive = false
    }
    // channelsKey stands for `channels` (a new array on each progress update).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelsKey])

  const nowSecs = Math.floor(Date.now() / 1000)
  const upcoming = reminders.reminders
    .filter((r) => r.status === 'scheduled' && r.startSecs >= nowSecs)
    .sort((a, b) => a.startSecs - b.startSecs)
    .slice(0, 3)

  if ((picks == null || picks.length === 0) && upcoming.length === 0) return null

  const toggle = async (p: Pick): Promise<void> => {
    const { channel, entry } = p
    const existing = reminders.has(channel.itemId, entry.startSecs, entry.title)
    if (existing) {
      await reminders.cancel(existing.id)
      toast.show(`Rappel annulé : « ${entry.title} »`, 'info')
      return
    }
    const r = await reminders.add({
      streamId: channel.itemId,
      channelName: channel.name,
      channelIcon: channel.image,
      epgId: entry.epgId,
      title: entry.title,
      description: entry.description,
      startSecs: entry.startSecs,
      endSecs: entry.endSecs,
      mode: 'notify'
    })
    if (r) toast.show(`Rappel ajouté : « ${entry.title} »`, 'success')
    else toast.show('Impossible d’ajouter le rappel.', 'error')
  }

  return (
    <FocusZone
      focusKey="live-tonight"
      className="hidden w-80 shrink-0 flex-col gap-4 overflow-y-auto pb-4 pr-6 pt-4 xl:flex"
    >
      {picks != null && picks.length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-gray-800 bg-surface-raised p-5">
          <div>
            <h2 className="text-xl font-extrabold">Pour toi ce soir</h2>
            <p className="mt-1 text-xs text-gray-400">
              À suivre sur les chaînes que tu regardes le plus.
            </p>
          </div>
          {picks.map((p) => {
            const set = reminders.has(p.channel.itemId, p.entry.startSecs, p.entry.title) != null
            return (
              <div
                key={`${p.channel.itemId}:${p.entry.startSecs}`}
                className="flex flex-col gap-1 border-t border-gray-800 pt-3"
              >
                <span className="text-xs text-gray-400">
                  {when(p.entry.startSecs)} · {displayName(p.channel.name)}
                </span>
                <span className="text-[15px] font-semibold text-gray-100">{p.entry.title}</span>
                <span className="text-xs text-amber-300">Tu regardes souvent cette chaîne</span>
                <FocusButton
                  type="button"
                  aria-pressed={set}
                  onClick={() => void toggle(p)}
                  className={cn(
                    'mt-1 min-h-9 self-start rounded-xl border px-3 text-[13px] font-semibold transition-colors',
                    set
                      ? 'border-gray-700 text-gray-300 hover:text-white'
                      : 'border-red-800 bg-red-900 text-red-300 hover:text-red-200'
                  )}
                >
                  {set ? 'Rappel prévu · annuler' : 'Me rappeler'}
                </FocusButton>
              </div>
            )
          })}
        </section>
      )}
      {upcoming.length > 0 && (
        <section className="flex flex-col gap-2.5 rounded-2xl border border-gray-800 bg-surface-raised p-5">
          <h2 className="text-xl font-extrabold">Mes rappels</h2>
          {upcoming.map((r) => (
            <div key={r.id} className="flex justify-between gap-2 text-sm">
              <span className="min-w-0 truncate text-gray-100">{r.title}</span>
              <span className="shrink-0 text-gray-400">
                {when(r.startSecs)} · {displayName(r.channelName)}
              </span>
            </div>
          ))}
        </section>
      )}
    </FocusZone>
  )
}
