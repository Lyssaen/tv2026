#!/usr/bin/env node
/**
 * Assembles the LG webOS app from the single UI source of truth (tizen-app/).
 *
 *   node webos-app/build-ipk.mjs              -> stages webos-app/dist/app/ (ready for ares-package)
 *   node webos-app/build-ipk.mjs --package    -> also runs `ares-package` (webOS CLI must be on PATH)
 *
 * What differs from the Samsung build:
 *  - js/avplay.js (Samsung webapis.avplay) is replaced by js/player-webos.js (HTML5 <video>),
 *    which exposes the same window.TV2026Player interface.
 *  - index.html: no $WEBAPIS/webapis.js script, no <object type="application/avplayer">.
 *  - js/loader.js: loads js/player-webos.js and pulls the PC OTA bundle from /api/webos/bundle
 *    (same HMAC mechanism as Samsung, LG player inside); its embedded hash is the webOS bundle hash.
 *  - appinfo.json replaces config.xml.
 * The transforms live in webos-app/webos-assembly.mjs, shared with the PC OTA bundle (tizenBundle.ts).
 * Zero npm dependencies.
 */
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { validateTizenApp } from '../tizen-app/build-wgt.mjs'
import {
  SAMSUNG_PLAYER_FILE,
  WEBOS_PLAYER_FILE,
  transformWebosIndexHtml,
  transformWebosLoader
} from './webos-assembly.mjs'

const __filename = fileURLToPath(import.meta.url)
const WEBOS_DIR = path.dirname(__filename)
const TIZEN_DIR = path.resolve(WEBOS_DIR, '..', 'tizen-app')
const DIST_DIR = path.join(WEBOS_DIR, 'dist')
const STAGE_DIR = path.join(DIST_DIR, 'app')

const DROP = new Set(['config.xml', SAMSUNG_PLAYER_FILE])

function stripStringsAndComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
}

function checkEs2017(rel, src) {
  new vm.Script(src, { filename: rel })
  const s = stripStringsAndComments(src)
  if (/\?\./.test(s) || /\?\?/.test(s))
    throw new Error(`${rel} : opérateur ES2020 (?. ou ??) interdit sur TV.`)
  if (/\.replaceAll\s*\(/.test(s)) throw new Error(`${rel} : replaceAll (ES2021) interdit sur TV.`)
  if (/catch\s*\{/.test(s))
    throw new Error(`${rel} : optional catch binding (ES2019) interdit sur TV.`)
}

const ROOT_START = '<!-- TV2026_ROOT_START -->'
const ROOT_END = '<!-- TV2026_ROOT_END -->'
const normLf = (s) => String(s).replace(/\r\n/g, '\n')

/**
 * OTA content hash of the staged app, identical to loadWebosOtaBundle() on the PC
 * (src/main/remoteServer/tizenBundle.ts): when the PC serves this exact UI, the loader keeps the embedded copy.
 */
function computeWebosEmbeddedHash(byName) {
  const idx = normLf(byName.get('index.html'))
  const s = idx.indexOf(ROOT_START)
  const e = idx.indexOf(ROOT_END)
  if (s === -1 || e === -1 || e <= s)
    throw new Error('index.html : marqueurs TV2026_ROOT introuvables.')
  const bodyHtml = idx.slice(s + ROOT_START.length, e).trim()
  const parts = [
    bodyHtml,
    'css/app.css',
    'js/xtream.js',
    'js/api.js',
    WEBOS_PLAYER_FILE,
    'js/app.js'
  ].map((p, i) => (i === 0 ? p : normLf(byName.get(p))))
  return crypto.createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16)
}

export function stageWebosApp(stageDir = STAGE_DIR) {
  const entries = validateTizenApp(TIZEN_DIR)
  fs.rmSync(stageDir, { recursive: true, force: true })
  fs.mkdirSync(stageDir, { recursive: true })

  const files = []
  for (const entry of entries) {
    if (DROP.has(entry.name) || entry.name === 'js/loader.js') continue
    let data = entry.data
    if (entry.name === 'index.html')
      data = Buffer.from(transformWebosIndexHtml(data.toString('utf8')), 'utf8')
    files.push({ name: entry.name, data })
  }

  const player = fs.readFileSync(path.join(WEBOS_DIR, WEBOS_PLAYER_FILE))
  checkEs2017(WEBOS_PLAYER_FILE, player.toString('utf8'))
  files.push({ name: WEBOS_PLAYER_FILE, data: player })

  // validateTizenApp stamped loader.js with the Samsung hash: restart from the source and stamp the webOS one.
  const byName = new Map(files.map((f) => [f.name, f.data.toString('utf8')]))
  const embeddedHash = computeWebosEmbeddedHash(byName)
  const rawLoader = fs.readFileSync(path.join(TIZEN_DIR, 'js', 'loader.js'), 'utf8')
  if (!rawLoader.includes('__TV2026_EMBEDDED_HASH__'))
    throw new Error('js/loader.js : marqueur __TV2026_EMBEDDED_HASH__ manquant.')
  const loader = transformWebosLoader(rawLoader).replace('__TV2026_EMBEDDED_HASH__', embeddedHash)
  checkEs2017('js/loader.js', loader)
  files.push({ name: 'js/loader.js', data: Buffer.from(loader, 'utf8') })

  const appinfoRaw = fs.readFileSync(path.join(WEBOS_DIR, 'appinfo.json'), 'utf8')
  const appinfo = JSON.parse(appinfoRaw)
  for (const key of ['id', 'version', 'type', 'main', 'title', 'icon']) {
    if (!appinfo[key]) throw new Error(`appinfo.json : champ « ${key} » manquant.`)
  }
  files.push({ name: 'appinfo.json', data: Buffer.from(appinfoRaw, 'utf8') })

  for (const f of files) {
    const dest = path.join(stageDir, f.name)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, f.data)
  }
  return { stageDir, fileCount: files.length, appinfo }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const res = stageWebosApp()
  console.log(
    `[webos:stage] Application prête : ${res.stageDir} (${res.fileCount} fichiers, id ${res.appinfo.id})`
  )
  if (process.argv.includes('--package')) {
    const r = spawnSync('ares-package', [res.stageDir, '-o', DIST_DIR], {
      stdio: 'inherit',
      shell: process.platform === 'win32'
    })
    if (r.error || r.status !== 0) {
      console.error(
        '[webos:package] ares-package a échoué ou est introuvable (installez @webos-tools/cli, voir webos-app/README.md).'
      )
      process.exit(1)
    }
    console.log(`[webos:package] Paquet .ipk généré dans ${DIST_DIR}`)
  } else {
    console.log(
      `[webos:stage] Étape suivante : ares-package ${path.relative(process.cwd(), res.stageDir) || '.'} -o ${path.relative(process.cwd(), DIST_DIR) || '.'}`
    )
  }
}
