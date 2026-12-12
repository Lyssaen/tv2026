/**
 * Audio / subtitle tracks of a media file, from the probe's JSON.
 *
 * Two shapes are accepted, so the mapping does not depend on the tool:
 *  - mpv's `track-list` property (what mediaProbe prints): an array of
 *    `{ type: 'video' | 'audio' | 'sub', lang?, codec?, title?, default, forced }`;
 *  - ffprobe's `-show_streams -of json`: `{ streams: [{ codec_type, codec_name,
 *    tags: { language, title }, disposition: { default, forced } }] }`.
 *
 * Languages are normalised (ISO 639-2 B/T, 639-1, English names → "fr", "en"…)
 * by @shared/languages; "und" becomes null.
 */
import { normalizeLangCode, type MediaTrack, type MediaTracks } from '@shared/languages'

type Json = Record<string, unknown>

function isObj(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null
}

function flag(v: unknown): boolean {
  return v === true || v === 1 || v === 'yes'
}

function fromMpv(list: unknown[]): MediaTracks {
  const out: MediaTracks = { audio: [], subtitles: [] }
  for (const t of list) {
    if (!isObj(t)) continue
    const track: MediaTrack = {
      lang: normalizeLangCode(str(t.lang)),
      codec: str(t.codec),
      title: str(t.title),
      forced: flag(t.forced),
      default: flag(t.default)
    }
    if (t.type === 'audio') out.audio.push(track)
    else if (t.type === 'sub') out.subtitles.push(track)
  }
  return out
}

function fromFfprobe(streams: unknown[]): MediaTracks {
  const out: MediaTracks = { audio: [], subtitles: [] }
  for (const st of streams) {
    if (!isObj(st)) continue
    const tags = isObj(st.tags) ? st.tags : {}
    const disp = isObj(st.disposition) ? st.disposition : {}
    const track: MediaTrack = {
      lang: normalizeLangCode(str(tags.language) ?? str(tags.LANGUAGE)),
      codec: str(st.codec_name),
      title: str(tags.title) ?? str(tags.TITLE),
      forced: flag(disp.forced),
      default: flag(disp.default)
    }
    if (st.codec_type === 'audio') out.audio.push(track)
    else if (st.codec_type === 'subtitle') out.subtitles.push(track)
  }
  return out
}

/** Tracks from an mpv track-list array or an ffprobe document; null if unusable. */
export function tracksFromProbeJson(json: unknown): MediaTracks | null {
  if (Array.isArray(json)) return fromMpv(json)
  if (isObj(json) && Array.isArray(json.streams)) return fromFfprobe(json.streams)
  return null
}

/** Same, from the raw JSON text (null when it does not parse). */
export function parseTracksJson(text: string | null | undefined): MediaTracks | null {
  if (!text) return null
  try {
    return tracksFromProbeJson(JSON.parse(text))
  } catch {
    return null
  }
}
