import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { COOKIE_MAX_AGE_SECS } from '@main/remoteServer/auth'
import { loadPhoneBundle, PHONE_CSP } from '@main/remoteServer/phoneBundle'
import { RemoteServer, type RemoteServerDeps } from '@main/remoteServer/RemoteServer'

const INDEX = '<!doctype html><title>Zapp</title><div id="root"></div>'

let dir: string
let base: string
let cookie: string
let pairUrl: string
let srv: RemoteServer

/** Les routes de la page ne lisent ni les dépôts ni le lecteur. */
function makeDeps(phoneBundle: RemoteServerDeps['phoneBundle']): RemoteServerDeps {
  return {
    platform: 'win32',
    emit: vi.fn(),
    getForbiddenUrlTokens: () => [],
    log: vi.fn(),
    phoneBundle
  } as unknown as RemoteServerDeps
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'zapp-bundle-'))
  writeFileSync(join(dir, 'index.html'), INDEX)
  writeFileSync(join(dir, 'app-abc.js'), 'export {}')
  writeFileSync(join(dir, 'style-abc.css'), 'body{}')
  writeFileSync(join(dir, 'f-abc.woff2'), Buffer.from([0x77, 0x4f, 0x46, 0x32]))
  writeFileSync(join(dir, 'notes.txt'), 'privé')
  mkdirSync(join(dir, 'sous-dossier.js'))

  srv = new RemoteServer(null, '127.0.0.1')
  srv.attach(makeDeps(loadPhoneBundle(dir)))
  const st = await srv.configure({ enabled: true, port: 0 })
  base = st.baseUrl!
  pairUrl = st.pairUrl!
  const paired = await fetch(pairUrl, { redirect: 'manual' })
  cookie = paired.headers.get('set-cookie')!.split(';')[0]!
})

afterAll(async () => {
  await srv.stop()
  rmSync(dir, { recursive: true, force: true })
})

describe('page Zapp du téléphone', () => {
  it('charge seulement les types connus', () => {
    const b = loadPhoneBundle(dir)!
    expect(b.indexHtml.toString()).toBe(INDEX)
    expect([...b.assets.keys()].sort()).toEqual(['app-abc.js', 'f-abc.woff2', 'style-abc.css'])
    expect(b.assets.get('app-abc.js')!.type).toBe('text/javascript; charset=utf-8')
    expect(b.assets.get('style-abc.css')!.type).toBe('text/css; charset=utf-8')
    expect(b.assets.get('f-abc.woff2')!.type).toBe('font/woff2')
    expect(loadPhoneBundle(join(dir, 'absent'))).toBeNull()
  })

  it('applique la CSP stricte prévue', () => {
    expect(PHONE_CSP).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' http: https: data:; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    )
  })

  it('sert /zapp aux téléphones appairés seulement', async () => {
    const anon = await fetch(`${base}/zapp`)
    expect(await anon.text()).toContain('id="pinForm"')
    expect(anon.headers.get('set-cookie')).toBeNull()

    const ok = await fetch(`${base}/zapp`, { headers: { cookie } })
    expect(ok.status).toBe(200)
    expect(await ok.text()).toBe(INDEX)
    expect(ok.headers.get('content-security-policy')).toBe(PHONE_CSP)
    expect(ok.headers.get('cache-control')).toBe('no-store')
    expect(ok.headers.get('set-cookie')).toContain(`Max-Age=${COOKIE_MAX_AGE_SECS}`)
  })

  it('appaire par jeton de lancement comme /', async () => {
    const man = (await (
      await fetch(`${base}/manifest.webmanifest`, { headers: { cookie } })
    ).json()) as { start_url: string }
    const launch = new URL(man.start_url, base).search

    const ok = await fetch(`${base}/zapp${launch}`)
    expect(await ok.text()).toBe(INDEX)
    expect(ok.headers.get('set-cookie')).toContain(`Max-Age=${COOKIE_MAX_AGE_SECS}`)

    const stale = await fetch(`${base}/zapp?pair=perime`)
    expect(await stale.text()).toContain('Le QR code a changé')
    expect(stale.headers.get('set-cookie')).toBeNull()
  })

  it('sert les fichiers avec un cache long, et rien d’autre', async () => {
    const js = await fetch(`${base}/phone-assets/app-abc.js`)
    expect(js.status).toBe(200)
    expect(await js.text()).toBe('export {}')
    expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8')
    expect(js.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(js.headers.get('x-content-type-options')).toBe('nosniff')
    for (const p of ['old-123.js', 'index.html', 'notes.txt', '..%2f..%2fpackage.json'])
      expect((await fetch(`${base}/phone-assets/${p}`)).status).toBe(404)
  })

  it('explique quoi faire si la page n’est pas construite', async () => {
    srv.attach(makeDeps(null))
    const res = await fetch(`${base}/zapp`, { headers: { cookie } })
    expect(res.status).toBe(503)
    expect(await res.text()).toContain('npm run build:phone')
    expect((await fetch(`${base}/phone-assets/app-abc.js`)).status).toBe(404)
  })
})
