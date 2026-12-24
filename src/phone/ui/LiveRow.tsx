/** Une chaîne d'une liste : la toucher la lance, l'étoile la garde en favori. */
import type { ReactElement } from 'react'
import type { FavoriteEntry } from '@shared/types/phoneApi'
import { favoriteKey, setListedFavorite } from '../lib/actions'
import { launch } from '../lib/launch'
import { isBusy, useSending } from '../lib/resource'
import { phoneStore } from '../lib/store'
import { ChannelRow } from './ChannelRow'

export function LiveRow({
  entry,
  favorite
}: {
  entry: FavoriteEntry
  /** Absent : pas encore connu. */
  favorite?: boolean
}): ReactElement {
  useSending()
  const { title, image, available } = entry
  return (
    <ChannelRow
      channel={{ title, image }}
      note={available ? undefined : 'Indisponible'}
      favorite={favorite}
      onPlay={() => {
        if (!available) {
          return phoneStore.set({ toast: 'Cette chaîne n’est plus dans le catalogue.' })
        }
        const { id, sourceId } = entry
        void launch({
          title,
          payload: { type: 'live', id, ...(sourceId ? { sourceId } : {}) }
        })
      }}
      onFavorite={() => {
        if (!isBusy(favoriteKey(entry))) void setListedFavorite(entry, !favorite)
      }}
    />
  )
}
