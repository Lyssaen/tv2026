import { useState, type ReactElement } from 'react'
import type { ChannelItem, LiveNowItem } from '@shared/types/phoneApi'
import { IconBroadcast, IconStar } from '@renderer/components/ui/icons'
import { cn } from '@renderer/components/ui/cn'
import { ProgressBar } from '@renderer/components/ui/ProgressBar'
import { programmeProgress, useClock } from '../lib/clock'
import { fmtClock } from '../lib/format'
import { IconButton } from './Button'
import { IconStarOutline } from './icons'

type ProgrammeNow = Pick<LiveNowItem, 'title' | 'startSecs' | 'endSecs'>

/** Une chaîne et, s'il est connu, son programme en cours. */
export function ChannelRow({
  channel,
  now,
  note,
  favorite,
  even = false,
  onPlay,
  onFavorite
}: {
  channel: Pick<ChannelItem, 'title' | 'image' | 'number'>
  now?: ProgrammeNow
  /** Ce qui ne va pas avec cette chaîne. */
  note?: string
  /** Absent : pas encore connu, l'étoile n'est pas montrée. */
  favorite?: boolean
  /** Toujours la même hauteur : le programme qui arrive ne déplace pas les lignes. */
  even?: boolean
  onPlay: () => void
  onFavorite: () => void
}): ReactElement {
  return (
    <div
      className={cn('flex items-center gap-3 px-4', even ? 'h-[74px]' : 'min-h-[60px] py-[9px]')}
    >
      <button
        type="button"
        onClick={onPlay}
        className="flex min-h-[46px] min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
      >
        <ChannelMark channel={channel} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{channel.title}</span>
          {note && <span className="block text-[13px] text-amber-300">{note}</span>}
          {now && <Programme programme={now} />}
        </span>
      </button>
      {favorite === undefined ? (
        <span className="size-11 flex-none" />
      ) : (
        <IconButton
          label={
            favorite
              ? `Retirer ${channel.title} des favoris`
              : `Ajouter ${channel.title} aux favoris`
          }
          onClick={onFavorite}
          className={favorite ? 'text-amber-300' : 'text-gray-400'}
        >
          {favorite ? <IconStar size={22} /> : <IconStarOutline />}
        </IconButton>
      )}
    </div>
  )
}

function Programme({ programme }: { programme: ProgrammeNow }): ReactElement {
  const progress = programmeProgress(programme, useClock())
  return (
    <>
      <span className="flex text-[13px] text-gray-400">
        <span className="truncate">{programme.title}</span>
        <span className="flex-none">, jusqu’à {fmtClock(programme.endSecs)}</span>
      </span>
      {progress !== null && <ProgressBar value={progress} className="mt-1.5 h-1! bg-gray-800!" />}
    </>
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
