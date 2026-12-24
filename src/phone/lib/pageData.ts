/** Une réponse du PC pour une page, relue quand une lecture commence ou finit. */
import { api, type Params } from './api'
import { phonePlayer } from './launch'
import { useResource } from './resource'
import { usePhone } from './store'
import { activeScreens } from './target'

/** La désignation d'un titre dans l'adresse d'une fiche. */
export const titleParams = (id: number, sourceId?: string): Params => ({
  id: String(id),
  ...(sourceId ? { sourceId } : {})
})

/** `params` à `null` : ils ne sont pas encore connus, rien n'est demandé. */
export function usePageData<T>(
  key: string,
  path: string,
  params?: Params | null,
  timeoutMs?: number
): ReturnType<typeof useResource<T>> {
  const stamp = usePhone((s) =>
    [s.connected, activeScreens(s), s.tv?.player.title, s.player?.title].join()
  )
  return useResource<T>(
    key,
    params === null
      ? null
      : async (signal) => {
          // La position d'une lecture d'ici part encore : la relire après, pas avant.
          await phonePlayer.settled()
          return api.get<T>(path, params, { signal, timeoutMs })
        },
    stamp
  )
}
