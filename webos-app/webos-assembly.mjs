/**
 * Single source of truth for how the LG webOS client is derived from tizen-app/.
 * Used by webos-app/build-ipk.mjs (installed .ipk) AND by the PC OTA bundle
 * (src/main/remoteServer/tizenBundle.ts -> loadWebosOtaBundle), so both always match.
 * Plain ESM, zero dependencies.
 */

/** Samsung player file in tizen-app/, dropped on webOS. */
export const SAMSUNG_PLAYER_FILE = 'js/avplay.js'
/** LG player file (relative to webos-app/), same window.TV2026Player interface. */
export const WEBOS_PLAYER_FILE = 'js/player-webos.js'
/** PC endpoint serving the HMAC-signed webOS OTA bundle. */
export const TIZEN_OTA_PATH = '/api/tizen/bundle'
export const WEBOS_OTA_PATH = '/api/webos/bundle'

function mustReplace(src, search, replacement, label) {
  if (!src.includes(search)) throw new Error(`webos : motif introuvable dans ${label} : ${search}`)
  return src.replace(search, replacement)
}

/** OTA/root markup: drop the Samsung <object type="application/avplayer">. */
export function transformWebosBodyHtml(html) {
  return html.replace(/[ \t]*<object id="av-player"[^>]*><\/object>\n?/, '')
}

/** Full index.html: no Samsung WebAPIs script, LG title, no AVPlay object. */
export function transformWebosIndexHtml(html) {
  let out = html.replace(/[ \t]*<!-- Samsung Tizen WebAPIs[^\n]*\n/, '')
  out = mustReplace(
    out,
    '<script type="text/javascript" src="$WEBAPIS/webapis/webapis.js"></script>',
    '',
    'index.html'
  )
  out = out.replace(/<title>[^<]*<\/title>/, '<title>TV2026 — LG webOS</title>')
  return transformWebosBodyHtml(out)
}

/** loader.js: boot the LG player and fetch the webOS OTA bundle from the PC. */
export function transformWebosLoader(src) {
  let out = mustReplace(src, `'${SAMSUNG_PLAYER_FILE}'`, `'${WEBOS_PLAYER_FILE}'`, 'js/loader.js')
  out = mustReplace(out, `'${TIZEN_OTA_PATH}'`, `'${WEBOS_OTA_PATH}'`, 'js/loader.js')
  return out
}
