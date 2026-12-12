import { describe, expect, it } from 'vitest'
import { parseTracksJson, tracksFromProbeJson } from '../../src/main/quality/mediaTracks'

describe('tracksFromProbeJson', () => {
  it('maps an ffprobe -show_streams document', () => {
    const ffprobe = {
      streams: [
        { index: 0, codec_type: 'video', codec_name: 'h264' },
        {
          index: 1,
          codec_type: 'audio',
          codec_name: 'ac3',
          channels: 6,
          tags: { language: 'fre', title: 'Français 5.1' },
          disposition: { default: 1, forced: 0 }
        },
        {
          index: 2,
          codec_type: 'audio',
          codec_name: 'aac',
          tags: { language: 'jpn' },
          disposition: { default: 0 }
        },
        { index: 3, codec_type: 'audio', codec_name: 'aac', tags: { language: 'und' } },
        {
          index: 4,
          codec_type: 'subtitle',
          codec_name: 'ass',
          tags: { LANGUAGE: 'fra' },
          disposition: { default: 0, forced: 1 }
        },
        { index: 5, codec_type: 'subtitle', codec_name: 'subrip', tags: { language: 'eng' } },
        { index: 6, codec_type: 'attachment', codec_name: 'ttf' }
      ]
    }
    expect(tracksFromProbeJson(ffprobe)).toEqual({
      audio: [
        { lang: 'fr', codec: 'ac3', title: 'Français 5.1', forced: false, default: true },
        { lang: 'ja', codec: 'aac', title: null, forced: false, default: false },
        { lang: null, codec: 'aac', title: null, forced: false, default: false }
      ],
      subtitles: [
        { lang: 'fr', codec: 'ass', title: null, forced: true, default: false },
        { lang: 'en', codec: 'subrip', title: null, forced: false, default: false }
      ]
    })
  })

  it('maps an mpv track-list array, ignoring video and junk entries', () => {
    expect(
      tracksFromProbeJson([
        { type: 'video', codec: 'hevc' },
        { type: 'audio', lang: 'ger', codec: 'dts' },
        { type: 'sub', codec: 'dvb_subtitle' },
        null,
        'x'
      ])
    ).toEqual({
      audio: [{ lang: 'de', codec: 'dts', title: null, forced: false, default: false }],
      subtitles: [{ lang: null, codec: 'dvb_subtitle', title: null, forced: false, default: false }]
    })
  })

  it('rejects anything else', () => {
    expect(tracksFromProbeJson({ foo: 1 })).toBeNull()
    expect(tracksFromProbeJson(42)).toBeNull()
    expect(parseTracksJson('not json')).toBeNull()
    expect(parseTracksJson('')).toBeNull()
    expect(parseTracksJson('[]')).toEqual({ audio: [], subtitles: [] })
  })
})
