import { describe, expect, it } from 'vitest'
import type { IptvConnectionProfile } from '../../src/shared/index'
import { scopeOptions } from '../../src/renderer/src/lib/sourceScope'

function conn(
  p: Partial<IptvConnectionProfile> & { id: string; name: string }
): IptvConnectionProfile {
  return {
    isMaster: false,
    sourceType: 'xtream',
    configured: true,
    baseUrl: null,
    m3u: { hasConfig: false, inputKind: null, displayLocation: null, displayEpgUrl: null },
    maxConnections: 1,
    maxConnectionsOverride: null,
    includeInMix: true,
    ...p
  }
}

describe('scopeOptions', () => {
  it('is empty without any connection', () => {
    expect(scopeOptions([])).toEqual([])
  })

  it('lists Master, the secondary connections, then « Tout mixer »', () => {
    const opts = scopeOptions([
      conn({ id: 'sec', name: 'Secours', sourceType: 'm3u' }),
      conn({ id: 'default', name: 'Principal', isMaster: true }),
      conn({ id: 'sport', name: 'Sport', includeInMix: false })
    ])
    expect(opts.map((o) => [o.scope, o.name, o.detail])).toEqual([
      ['master', 'Principal', 'Master · Xtream'],
      ['sec', 'Secours', 'Secondaire · Playlist M3U'],
      ['sport', 'Sport', 'Secondaire · Xtream'],
      ['mix', 'Tout mixer', 'Master + 1 secondaire']
    ])
  })

  it('says when no secondary connection is in the Mix', () => {
    const opts = scopeOptions([
      conn({ id: 'default', name: 'Principal', isMaster: true }),
      conn({ id: 'b', name: 'B', includeInMix: false })
    ])
    expect(opts.at(-1)!.detail).toBe('Master seul (aucune connexion secondaire dans le Mix)')
  })
})
