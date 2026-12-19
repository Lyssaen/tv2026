import { describe, expect, it } from 'vitest'
import { browseLangFilter } from '@main/remoteServer/RemoteServer'

const q = (s: string): URLSearchParams => new URLSearchParams(s)

describe('browseLangFilter (TV /api/browse)', () => {
  it('keeps everything without parameters', () => {
    expect(browseLangFilter(q('kind=movie'))).toBeNull()
  })

  it('reads the audio language and the French subtitles flag', () => {
    expect(browseLangFilter(q('audio=fr'))).toEqual({ audio: 'fr', subFr: false })
    expect(browseLangFilter(q('audio=vo&subFr=1'))).toEqual({ audio: 'vo', subFr: true })
    expect(browseLangFilter(q('subFr=1'))).toEqual({ audio: null, subFr: true })
  })

  it('ignores unknown values', () => {
    expect(browseLangFilter(q('audio=de&subFr=yes'))).toBeNull()
  })
})
