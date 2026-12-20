/**
 * Butter-yellow banner shown while the download queue waits for a playback to
 * end (single provider connection, see main ConnectionLock).
 */
import type { ReactElement } from 'react'
import { useConnectionBusy } from '../../lib/connectionLock'
import { useDownloads } from '../../lib/downloads'
import { IconPause } from '../../components/ui'

export function PlaybackPauseBanner({
  title,
  device,
  className = ''
}: {
  /** Device that plays, when it is not this PC. */
  device?: string | null
  /** What is being played, when known (e.g. from a remote device). */
  title?: string | null
  className?: string
}): ReactElement | null {
  const busy = useConnectionBusy()
  const { items } = useDownloads()
  // Empty queue: nothing is « en pause ».
  const waiting = items.some(
    (it) =>
      it.status === 'queued' ||
      it.status === 'downloading' ||
      it.status === 'retrying' ||
      it.status === 'paused'
  )
  if (!busy.busy || busy.reason !== 'playback' || !waiting) return null
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-3.5 rounded-2xl border border-amber-800 bg-amber-900 px-5 py-4 ${className}`}
    >
      <span className="text-amber-300" aria-hidden="true">
        <IconPause size={20} />
      </span>
      <p className="min-w-0 flex-1 basis-80 text-sm leading-relaxed text-gray-100">
        <strong className="font-semibold">File en pause</strong> pendant la lecture
        {title ? ` de « ${title} »` : ''}
        {device ? ` sur ${device}` : ''}… elle reprendra toute seule à la fin, là où elle s’était
        arrêtée.
      </p>
    </div>
  )
}
