import { EventEmitter } from 'events'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ConnectionLock } from '../../src/main/lock/ConnectionLock'
import { probeMedia, parseProbeOutput, parseProbeTracks } from '../../src/main/quality/mediaProbe'

type FakeChild = EventEmitter & {
  stdout: EventEmitter
  stderr: EventEmitter
  kill: ReturnType<typeof vi.fn>
  exitCode: number | null
}

function fakeMpv(
  stdout: string | null,
  code = 0
): { spawn: ReturnType<typeof vi.fn>; child: FakeChild } {
  const child = new EventEmitter() as FakeChild
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  child.exitCode = null
  child.kill = vi.fn(() => {
    setTimeout(() => {
      child.exitCode = 143
      child.emit('close', null)
    }, 0)
    return true
  })
  const spawn = vi.fn(() => {
    if (stdout !== null) {
      setTimeout(() => {
        child.stdout.emit('data', Buffer.from(stdout))
        child.exitCode = code
        child.emit('close', code)
      }, 5)
    }
    return child
  })
  return { spawn, child }
}

describe('parseProbeOutput', () => {
  it('reads width, height and codec from the marker line', () => {
    expect(parseProbeOutput('noise\nTV2026PROBE 1920 800 hevc\n')).toEqual({
      width: 1920,
      height: 800,
      codec: 'hevc'
    })
  })
  it('returns null when mpv found no video', () => {
    expect(parseProbeOutput('TV2026PROBE   \n')).toBeNull()
    expect(parseProbeOutput('')).toBeNull()
  })
})

let lock: ConnectionLock
beforeEach(() => {
  lock = new ConnectionLock()
})

describe('probeMedia', () => {
  it('runs mpv on the first frame only, without audio, and returns the video info', async () => {
    const { spawn } = fakeMpv('TV2026PROBE 1920 1080 h264\n')
    const out = await probeMedia('http://p/movie/u/p/1.mkv', {
      binary: 'mpv',
      userAgent: 'UA',
      lock,
      spawnImpl: spawn
    })
    expect(out).toEqual({
      kind: 'ok',
      video: { width: 1920, height: 1080, codec: 'h264' },
      tracks: null
    })
    const args = spawn.mock.calls[0]![1] as string[]
    expect(args).toEqual(
      expect.arrayContaining(['--frames=1', '--ao=null', '--vo=null', '--no-config'])
    )
    expect(args[args.length - 1]).toBe('http://p/movie/u/p/1.mkv')
    expect(lock.isBusy()).toBe(false)
  })

  it('is busy (and spawns nothing) while a download or playback holds the connection', async () => {
    const held = await lock.acquire('playback')
    const { spawn } = fakeMpv('TV2026PROBE 1 1 h264\n')
    expect(
      await probeMedia('u', { binary: 'mpv', userAgent: 'UA', lock, spawnImpl: spawn })
    ).toEqual({ kind: 'busy' })
    expect(spawn).not.toHaveBeenCalled()
    lock.release(held)
  })

  it('kills mpv and yields when playback is requested meanwhile', async () => {
    const { spawn, child } = fakeMpv(null) // never answers on its own
    const probe = probeMedia('u', { binary: 'mpv', userAgent: 'UA', lock, spawnImpl: spawn })
    const playback = lock.acquire('playback')
    expect(await probe).toEqual({ kind: 'busy' })
    expect(child.kill).toHaveBeenCalled()
    expect((await playback).holder).toBe('playback')
  })

  it('times out (killing mpv) and reports an error when nothing comes back', async () => {
    vi.useFakeTimers()
    const { spawn, child } = fakeMpv(null)
    const probe = probeMedia('u', {
      binary: 'mpv',
      userAgent: 'UA',
      lock,
      spawnImpl: spawn,
      timeoutMs: 1000
    })
    await vi.advanceTimersByTimeAsync(1100)
    expect(await probe).toMatchObject({ kind: 'error' })
    expect(child.kill).toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('reports an error when mpv finds no video stream', async () => {
    const { spawn } = fakeMpv('', 2)
    expect(
      await probeMedia('u', { binary: 'mpv', userAgent: 'UA', lock, spawnImpl: spawn })
    ).toMatchObject({ kind: 'error' })
  })
})

// mpv's ${=track-list} as printed after the marker (one JSON line).
const TRACK_LIST = JSON.stringify([
  { id: 1, type: 'video', codec: 'hevc', default: true, forced: false },
  {
    id: 1,
    type: 'audio',
    lang: 'fre',
    codec: 'eac3',
    title: 'VFF 5.1',
    default: true,
    forced: false
  },
  { id: 2, type: 'audio', lang: 'eng', codec: 'aac', default: false, forced: false },
  {
    id: 1,
    type: 'sub',
    lang: 'fre',
    codec: 'subrip',
    title: 'Forcés',
    default: false,
    forced: true
  },
  { id: 2, type: 'sub', lang: 'fr', codec: 'hdmv_pgs_subtitle', default: false, forced: false }
])

describe('probe tracks', () => {
  it('reads the audio and subtitle tracks from the marker line', () => {
    const tracks = parseProbeTracks(`TV2026PROBE 1920 800 hevc TV2026TRACKS ${TRACK_LIST}\n`)
    expect(tracks).toEqual({
      audio: [
        { lang: 'fr', codec: 'eac3', title: 'VFF 5.1', forced: false, default: true },
        { lang: 'en', codec: 'aac', title: null, forced: false, default: false }
      ],
      subtitles: [
        { lang: 'fr', codec: 'subrip', title: 'Forcés', forced: true, default: false },
        { lang: 'fr', codec: 'hdmv_pgs_subtitle', title: null, forced: false, default: false }
      ]
    })
  })

  it('returns null without the marker or with broken JSON', () => {
    expect(parseProbeTracks('TV2026PROBE 1 1 h264')).toBeNull()
    expect(parseProbeTracks('TV2026TRACKS [{"type":')).toBeNull()
  })

  it('asks mpv for the track list and returns video + tracks', async () => {
    const { spawn } = fakeMpv(`TV2026PROBE 1920 1080 h264 TV2026TRACKS ${TRACK_LIST}\n`)
    const out = await probeMedia('u', { binary: 'mpv', userAgent: 'UA', lock, spawnImpl: spawn })
    expect(out).toMatchObject({
      kind: 'ok',
      video: { width: 1920 },
      tracks: { audio: [{ lang: 'fr' }, { lang: 'en' }] }
    })
    const args = spawn.mock.calls[0]![1] as string[]
    expect(args.find((a) => a.startsWith('--term-playing-msg='))).toContain('${=track-list}')
  })

  it('probes a local file without taking the connection (lock: null)', async () => {
    const held = await lock.acquire('playback')
    const { spawn } = fakeMpv(`TV2026PROBE 1280 720 h264 TV2026TRACKS ${TRACK_LIST}\n`)
    const out = await probeMedia('/films/a.mkv', {
      binary: 'mpv',
      userAgent: 'UA',
      lock: null,
      spawnImpl: spawn
    })
    expect(out.kind).toBe('ok')
    expect(lock.current()).toBe('playback')
    lock.release(held)
  })

  it('keeps the tracks when the picture is unknown', async () => {
    const { spawn } = fakeMpv(
      `TV2026PROBE (unavailable) (unavailable) (unavailable) TV2026TRACKS ${TRACK_LIST}\n`
    )
    const out = await probeMedia('u', { binary: 'mpv', userAgent: 'UA', lock, spawnImpl: spawn })
    expect(out).toMatchObject({ kind: 'ok', video: null })
  })
})
