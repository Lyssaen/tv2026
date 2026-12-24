/** Une chaîne d'une liste : la toucher la lance, l'étoile la garde en favori. */
import type { ReactElement } from 'react'
import type { FavoriteEntry, LiveNowItem } from '@shared/types/phoneApi'
import { favoriteKey, setListedFavorite } from '../lib/actions'
import { launch } from '../lib/launch'
import { isBusy, useSending } from '../lib/resource'
import { phoneStore } from '../lib/store'
import { channelKey } from '../lib/useLiveNow'
import { ChannelRow } from './ChannelRow'

export function LiveRow({
  entry,
  favorite,
  number,
  now,
  even,
  onLaunch
}: {
  number?: number | null
  /** Le programme en cours, s'il est connu. */
  now?: LiveNowItem
  even?: boolean
  onLaunch?: () => void
  entry: FavoriteEntry
  /** Absent : pas encore connu. */
  favorite?: boolean
}): ReactElement {
  useSending()
  const { title, image, available, sourceName } = entry
  return (
    // `data-ch` : voir `useVisibleChannels`.
    <div data-ch={available ? channelKey(entry) : undefined}>
      <ChannelRow
        channel={{ title, image, number }}
        now={now}
        even={even}
        source={sourceName}
        note={available ? undefined : 'Indisponible'}
        favorite={favorite}
        onPlay={() => {
          if (!available) {
            return phoneStore.set({ toast: 'Cette chaîne n’est plus dans le catalogue.' })
          }
          const { id, sourceId } = entry
          onLaunch?.()
          void launch({
            title,
            payload: { type: 'live', id, ...(sourceId ? { sourceId } : {}) }
          })
        }}
        onFavorite={() => {
          if (!isBusy(favoriteKey(entry))) void setListedFavorite(entry, !favorite)
        }}
      />
    </div>
  )
}
