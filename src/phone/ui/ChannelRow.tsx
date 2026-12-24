import { useState, type ReactElement } from 'react'
import type { ChannelItem, LiveNowItem } from '@shared/types/phoneApi'
import { IconBroadcast, IconStar } from '@renderer/components/ui/icons'
import { ProgressBar } from '@renderer/components/ui/ProgressBar'
import { fmtClock } from '../lib/format'
import { IconButton } from './Button'
import { IconStarOutline } from './icons'

/** Une chaîne et, s'il est connu, son programme en cours. */
export function ChannelRow({
  channel,
  now,
  favorite,
  onPlay,
  onFavorite
}: {
  channel: Pick<ChannelItem, 'title' | 'image' | 'number'>
  now?: Pick<LiveNowItem, 'title' | 'startSecs' | 'endSecs'>
  favorite: boolean
  onPlay: () => void
  onFavorite: () => void
}): ReactElement {
  const progress = now && (Date.now() / 1000 - now.startSecs) / (now.endSecs - now.startSecs)
  return (
    <div className="flex min-h-[60px] items-center gap-3 px-4 py-[9px]">
      <button
        type="button"
        onClick={onPlay}
        className="flex min-h-[46px] min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
      >
        <ChannelMark channel={channel} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{channel.title}</span>
          {now && (
            <>
              <span className="flex text-[13px] text-gray-400">
                <span className="truncate">{now.title}</span>
                <span className="flex-none">, jusqu’à {fmtClock(now.endSecs)}</span>
              </span>
              <ProgressBar value={progress ?? 0} className="mt-1.5 h-1! bg-gray-800!" />
            </>
          )}
        </span>
      </button>
      <IconButton
        label={
          favorite ? `Retirer ${channel.title} des favoris` : `Ajouter ${channel.title} aux favoris`
        }
        onClick={onFavorite}
        className={favorite ? 'text-amber-300' : 'text-gray-400'}
      >
        {favorite ? <IconStar size={22} /> : <IconStarOutline />}
      </IconButton>
    </div>
  )
}

/** Le numéro de la chaîne, sinon son logo. */
function ChannelMark({
  channel: { number, image }
}: {
  channel: Pick<ChannelItem, 'image' | 'number'>
}): ReactElement {
  const [failed, setFailed] = useState(false)
  let mark = <IconBroadcast size={22} className="text-gray-400" />
  if (number != null) mark = <>{number}</>
  else if (image && !failed) {
    mark = (
      <img
        src={image}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="size-full object-contain p-1.5"
      />
    )
  }
  return (
    <span className="grid size-[46px] flex-none place-items-center overflow-hidden rounded-xl bg-surface-overlay text-sm font-extrabold">
      {mark}
    </span>
  )
}
