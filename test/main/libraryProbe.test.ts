import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp', isPackaged: false, getAppPath: () => '/tmp' }
}))

const { probePendingLibraryFiles, MAX_PROBE_ATTEMPTS } =
  await import('../../src/main/library/libraryProbe')
type Deps = Parameters<typeof probePendingLibraryFiles>[0]

const TRACKS = {
  audio: [{ lang: 'fr', codec: 'aac', title: null, forced: false, default: true }],
  subtitles: []
}

function deps(over: Partial<Deps> = {}): Deps & { saved: number[]; failed: number[] } {
  const saved: number[] = []
  const failed: number[] = []
  return {
    saved,
    failed,
    listToProbe: () => [
      { id: 1, filePath: '/films/a.mkv' },
      { id: 2, filePath: '/films/missing.mkv' },
      { id: 3, filePath: '/films/broken.mkv' }
    ],
    save: (id) => void saved.push(id),
    markFailed: (id) => void failed.push(id),
    resolveFile: async (p) => (p.includes('missing') ? null : p),
    binary: () => 'mpv',
    probe: vi.fn(async (file: string) =>
      file.includes('broken')
        ? ({ kind: 'error', message: 'x' } as const)
        : ({ kind: 'ok', video: null, tracks: TRACKS } as const)
    ),
    sleep: async () => undefined,
    onChanged: vi.fn(),
    ...over
  }
}

describe('background probe of the Bibliothèque files', () => {
  it('reads local files one by one, without the provider connection', async () => {
    const d = deps()
    expect(await probePendingLibraryFiles(d)).toBe(1)
    expect(d.saved).toEqual([1])
    expect(d.failed).toEqual([2, 3])
    expect(d.onChanged).toHaveBeenCalledTimes(1)
    expect(d.probe).toHaveBeenCalledWith('/films/a.mkv', expect.objectContaining({ lock: null }))
    expect(MAX_PROBE_ATTEMPTS).toBeGreaterThan(0)
  })

  it('does not retry in the same session a file that failed', async () => {
    const d = deps()
    await probePendingLibraryFiles(d)
    expect(d.probe).not.toHaveBeenCalledWith('/films/broken.mkv', expect.anything())
    expect(d.failed).toEqual([])
  })

  it('does nothing without mpv', async () => {
    const d = deps({ binary: () => null })
    expect(await probePendingLibraryFiles(d)).toBe(0)
    expect(d.probe).not.toHaveBeenCalled()
  })
})
