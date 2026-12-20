import type { ReactElement } from 'react'
import { useConnections } from '../lib/connections'

/**
 * Subtle badge identifying items coming from a secondary (Child) IPTV source.
 * Never rendered for Master items or when only 1 connection exists.
 */
export function SourceBadge({
  sourceId,
  className = ''
}: {
  sourceId?: string
  className?: string
}): ReactElement | null {
  const { childLabel } = useConnections()
  const label = childLabel(sourceId)
  if (!label) return null
  return (
    <span
      className={
        'inline-flex max-w-[110px] items-center truncate rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200 ring-1 ring-sky-400/30 backdrop-blur ' +
        className
      }
      title={`Source : ${label}`}
    >
      {label}
    </span>
  )
}
