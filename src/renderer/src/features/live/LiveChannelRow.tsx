import { memo, useEffect, useRef, useState, type ReactElement } from 'react'
import { displayName } from '@shared/displayName'
import type { EpgEntry, LiveStream } from '@shared/index'
import { api } from '../../lib/ipc'
import { formatClockFromEpochSecs } from '../../lib/format'
import { Button, FocusButton, Poster, IconPlay, IconTv } from '../../components/ui'
import { SourceBadge } from '../../components/SourceScopeBar'
import { FavoriteButton } from '../favorites/FavoriteButton'

/**
 * One channel row. The short EPG (now/next) is fetched lazily the first time the
 * row scrolls into view, so we never request the guide for thousands of unseen
 * channels. Results are cached in the main process for 60s.
 */
function LiveChannelRowImpl({
  channel,
  onPlay,
  onOpenGuide
}: {
  channel: LiveStream
  onPlay: (channel: LiveStream) => void
  /** Open the full programme guide (with reminder/record actions). */
  onOpenGuide: (channel: LiveStream) => void
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null)
  const [epg, setEpg] = useState<EpgEntry[] | null>(null)
  const requested = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || requested.current) return
        requested.current = true
        io.disconnect()
        void api()
          .live.epg(channel.streamId, 2, channel.sourceId)
          .then((r) => setEpg(r.ok ? r.data : []))
          .catch(() => setEpg([]))
      },
      { rootMargin: '200px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [channel.streamId, channel.sourceId])

  const now = epg?.find((e) => e.nowPlaying) ?? epg?.[0] ?? null
  const next = epg && now ? (epg.find((e) => e !== now) ?? null) : null
  const pct =
    now?.nowPlaying && now.startSecs != null && now.endSecs != null && now.endSecs > now.startSecs
      ? Math.min(
          100,
          Math.max(0, ((Date.now() / 1000 - now.startSecs) / (now.endSecs - now.startSecs)) * 100)
        )
      : null

  return (
    <div
      ref={ref}
      className="flex items-center gap-3 rounded-2xl border border-gray-800 bg-surface-raised p-3 transition-colors hover:border-gray-700"
    >
      {/* Logo + name + programme: one click target that plays the channel. */}
      <FocusButton
        type="button"
        onClick={() => onPlay(channel)}
        title={`Regarder ${displayName(channel.name)}`}
        className="group flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span className="block h-12 w-16 shrink-0 overflow-hidden rounded-xl bg-gray-800">
          <Poster
            src={channel.icon}
            alt={displayName(channel.name)}
            className="h-full w-full object-contain"
          />
        </span>
        <span className="block min-w-0 flex-1">
          <span className="flex items-center gap-2 truncate text-sm font-semibold text-gray-100 group-hover:text-white">
            <span className="truncate">
              {channel.number != null && <span className="text-gray-400">{channel.number} · </span>}
              {displayName(channel.name)}
            </span>
            <SourceBadge sourceId={channel.sourceId} />
          </span>
          {now ? (
            <>
              <span className="mt-0.5 block truncate text-[13px] text-gray-100">
                {now.nowPlaying && (
                  <span className="font-semibold text-accent-hover">En cours · </span>
                )}
                {now.title}
                {now.endSecs != null && (
                  <span className="text-gray-400">
                    {' '}
                    · jusqu’à {formatClockFromEpochSecs(now.endSecs)}
                  </span>
                )}
              </span>
              {pct != null && (
                <span className="mt-1.5 block h-1 max-w-xs overflow-hidden rounded-full bg-gray-800">
                  <span className="block h-full bg-red-500" style={{ width: `${pct}%` }} />
                </span>
              )}
              {next && (
                <span className="mt-1 block truncate text-xs text-gray-400">
                  Ensuite
                  {next.startSecs != null
                    ? ` à ${formatClockFromEpochSecs(next.startSecs)}`
                    : ''} : {next.title}
                </span>
              )}
            </>
          ) : (
            <span className="block text-xs text-gray-400">
              {epg === null ? 'Programme…' : 'Pas de guide'}
            </span>
          )}
        </span>
      </FocusButton>
      <Button
        size="sm"
        variant="ghost"
        icon={<IconTv size={14} />}
        title="Guide des programmes"
        onClick={() => onOpenGuide(channel)}
      >
        Guide
      </Button>
      <Button
        size="sm"
        variant="secondary"
        icon={<IconPlay size={14} />}
        onClick={() => onPlay(channel)}
      >
        Regarder
      </Button>
      <FavoriteButton
        variant="icon"
        req={{
          sourceId: channel.sourceId,
          kind: 'live',
          itemId: channel.streamId,
          name: channel.name,
          image: channel.icon,
          containerExtension: 'ts',
          categoryId: channel.categoryId
        }}
      />
    </div>
  )
}

export const LiveChannelRow = memo(LiveChannelRowImpl)
