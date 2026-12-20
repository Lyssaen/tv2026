/**
 * Entries of the sidebar source filter (#106 scopes): Master, each secondary
 * connection, then « Tout mixer ». Pure, so it can be tested without a DOM.
 */
import type { IptvConnectionProfile, SourceScope } from '@shared/index'

const TYPE_LABEL: Record<IptvConnectionProfile['sourceType'], string> = {
  xtream: 'Xtream',
  m3u: 'Playlist M3U'
}

/** First letter of the name, shown as the badge. */
function initial(name: string): string {
  return (name.trim()[0] ?? '?').toUpperCase()
}

export interface ScopeOption {
  scope: SourceScope
  name: string
  detail: string
  badge: string
}

/** Pure: the menu entries for the configured connections (exported for tests). */
export function scopeOptions(connections: IptvConnectionProfile[]): ScopeOption[] {
  const master = connections.find((c) => c.isMaster) ?? connections[0]
  if (!master) return []
  const children = connections.filter((c) => c.id !== master.id)
  const inMix = children.filter((c) => c.includeInMix).length
  return [
    {
      scope: 'master',
      name: master.name,
      detail: `Master · ${TYPE_LABEL[master.sourceType]}`,
      badge: initial(master.name)
    },
    ...children.map((c) => ({
      scope: c.id,
      name: c.name,
      detail: `Secondaire · ${TYPE_LABEL[c.sourceType]}`,
      badge: initial(c.name)
    })),
    {
      scope: 'mix',
      name: 'Tout mixer',
      detail:
        inMix === 0
          ? 'Master seul (aucune connexion secondaire dans le Mix)'
          : `Master + ${inMix} secondaire${inMix > 1 ? 's' : ''}`,
      badge: '✦'
    }
  ]
}
