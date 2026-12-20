/**
 * The LG webOS player (webos-app/js/player-webos.js) carries the same two
 * recovery guards as the Samsung AVPlay player (tizen-app/js/avplay.js):
 * a drop while paused waits for the user, and a drop after playback started
 * retries Direct Play with backoff before any PC HLS transcode.
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type FakeEl = {
  id: string
  textContent: string
  style: Record<string, string>
  classes: Set<string>
  classList: {
    add: (c: string) => void
    remove: (c: string) => void
    toggle: (c: string, on?: boolean) => void
    contains: (c: string) => boolean
  }
  setAttribute: (k: string, v: string) => void
  removeAttribute: (k: string) => void
  focus: () => void
  [k: string]: unknown
}

function fakeEl(id: string): FakeEl {
  const classes = new Set<string>()
  return {
    id,
    textContent: '',
    style: {},
    classes,
    classList: {
      add: (c) => void classes.add(c),
      remove: (c) => void classes.delete(c),
      toggle: (c, on) => {
        const want = on === undefined ? !classes.has(c) : on
        if (want) classes.add(c)
        else classes.delete(c)
      },
      contains: (c) => classes.has(c)
    },
    setAttribute: () => {},
    removeAttribute: () => {},
    focus: () => {}
  }
}

type Player = {
  play: (payload: unknown, opts?: unknown) => Promise<void>
  togglePause: () => void
  getState: () => { active: boolean; state: string }
  configure: (cb: { onToast?: (m: string) => void }) => void
}

function loadPlayer() {
  const els = new Map<string, FakeEl>()
  const get = (id: string): FakeEl => {
    if (!els.has(id)) els.set(id, fakeEl(id))
    return els.get(id)!
  }
  const video = get('fallbackVideo')
  let paused = true
  Object.assign(video, {
    src: '',
    currentTime: 0,
    error: null,
    load: () => {},
    pause: () => {
      paused = true
    },
    play: () => {
      paused = false
      return Promise.resolve()
    }
  })
  Object.defineProperty(video, 'paused', { get: () => paused })
  video.removeAttribute = (k: string) => {
    if (k === 'src') video.src = ''
  }

  const posts: string[] = []
  const api = {
    post: vi.fn(async (url: string) => {
      posts.push(url)
      if (url === '/api/media-link')
        return { streamUrl: 'http://pc.test/media/1.mkv', title: 'Dune' }
      if (url === '/api/hls/start')
        return { sessionId: 's1', playlistUrl: 'http://pc.test/hls/s1.m3u8' }
      return {}
    })
  }
  const document = {
    getElementById: get,
    body: fakeEl('body'),
    addEventListener: () => {}
  }
  const window: Record<string, unknown> = { TV2026Api: api }
  const src = fs.readFileSync(path.resolve(__dirname, '../../webos-app/js/player-webos.js'), 'utf8')
  vm.runInNewContext(src, {
    window,
    document,
    setTimeout,
    clearTimeout,
    URL,
    Date,
    console
  })
  const player = window.TV2026Player as Player
  const toasts: string[] = []
  player.configure({ onToast: (m) => void toasts.push(m) })
  return { player, video, posts, toasts, spinner: get('playerSpinnerTxt') }
}

function fire(video: FakeEl, name: string): void {
  const fn = video[name] as (() => void) | null
  if (fn) fn()
}

async function startPlaying(ctx: ReturnType<typeof loadPlayer>): Promise<void> {
  await ctx.player.play({ type: 'movie', id: 1 }, { title: 'Dune' })
  fire(ctx.video, 'onplaying')
  ctx.video.currentTime = 120
  fire(ctx.video, 'ontimeupdate')
}

describe('LG webOS player recovery guards', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not restart on its own after a drop while paused, and reconnects on Resume', async () => {
    const ctx = loadPlayer()
    await startPlaying(ctx)
    ctx.player.togglePause()
    expect(ctx.player.getState().state).toBe('paused')

    ctx.video.error = { code: 2 }
    fire(ctx.video, 'onerror')
    await vi.advanceTimersByTimeAsync(60000)

    expect(ctx.posts.filter((u) => u === '/api/media-link')).toHaveLength(1)
    expect(ctx.posts).not.toContain('/api/hls/start')
    expect(ctx.video.src).toBe('')
    expect(ctx.player.getState().state).toBe('paused')

    ctx.player.togglePause()
    await vi.advanceTimersByTimeAsync(100)
    expect(ctx.posts.filter((u) => u === '/api/media-link')).toHaveLength(2)
    expect(ctx.video.src).toBe('http://pc.test/media/1.mkv')
    expect(ctx.player.getState().state).toBe('playing')
  })

  it('retries Direct Play with backoff after a mid-playback drop instead of transcoding', async () => {
    const ctx = loadPlayer()
    await startPlaying(ctx)

    ctx.video.error = { code: 2 }
    fire(ctx.video, 'onerror')
    expect(ctx.spinner.textContent).toContain('(1/5)')
    expect(ctx.posts.filter((u) => u === '/api/media-link')).toHaveLength(1)
    ctx.video.currentTime = 0
    await vi.advanceTimersByTimeAsync(1500)
    expect(ctx.posts.filter((u) => u === '/api/media-link')).toHaveLength(2)
    expect(ctx.video.src).toBe('http://pc.test/media/1.mkv')
    fire(ctx.video, 'onloadedmetadata')
    expect(ctx.video.currentTime).toBe(120)

    for (let i = 2; i <= 5; i++) {
      fire(ctx.video, 'onerror')
      expect(ctx.spinner.textContent).toContain('(' + i + '/5)')
      await vi.advanceTimersByTimeAsync(10000)
    }
    expect(ctx.posts).not.toContain('/api/hls/start')

    fire(ctx.video, 'onerror')
    expect(ctx.player.getState().active).toBe(false)
    expect(ctx.posts).not.toContain('/api/hls/start')
  })

  it('still switches to PC HLS at once when the TV cannot decode the stream', async () => {
    const ctx = loadPlayer()
    await ctx.player.play({ type: 'movie', id: 1 }, { title: 'Dune' })
    ctx.video.error = { code: 4 }
    fire(ctx.video, 'onerror')
    await vi.advanceTimersByTimeAsync(0)
    expect(ctx.posts).toContain('/api/hls/start')
  })
})
