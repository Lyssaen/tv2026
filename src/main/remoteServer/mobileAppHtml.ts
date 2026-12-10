/**
 * Self-contained mobile-first web app served directly by RemoteServer.
 * Zero external assets or CDNs: works completely offline on the home Wi-Fi.
 *
 * Optimized for iPhone 14 (390x844 / ~664px Safari viewport) & iPhone SE (375x667 / ~553px):
 *  - All inputs & selects >= 16px (prevents iOS Safari auto-zoom) & >= 44px touch targets (Apple HIG).
 *  - Persistent 3-panel architecture + persistent search header (keeps iOS keyboard open & scroll intact).
 *  - Global target selector ("Lire sur" TV / PC / ce téléphone) persisted in localStorage.
 *  - 4-tab bottom bar (Accueil, Recherche, Direct, Télécommande) + persistent "Pilote" indicator.
 *  - 3-column poster grid, spacious episode & live rows with inline 44x44 "⋯" action drawer.
 *  - Compact, zero-scroll fluid D-pad remote with collapsible TV keyboard input.
 *  - 3-zone sticky bottom sheets (sticky header with 44x44 close + swipe-down, scrollable body, sticky footer).
 *  - Resilient SSE reconnection on visibilitychange/pageshow/online + 40s ping watchdog.
 */

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  )
}

/** Shown when a browser opens `/` without a valid paired session cookie. */
export function renderUnpairedHtml(message?: string, cspNonce?: string): string {
  const nonceAttr = cspNonce ? ` nonce="${escapeHtml(cspNonce)}"` : ''
  const msg = escapeHtml(
    message ??
      'Scannez le QR code dans TV2026 (Réglages → Application) ou saisissez le code PIN à 6 chiffres affiché sur le PC.'
  )
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<meta name="theme-color" content="#100d18" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="apple-mobile-web-app-title" content="TV2026" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<title>TV2026 — Appairage</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; min-height: 100dvh; background: #100d18; color: #f5f2fb;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body {
    display: flex; justify-content: center;
    padding: calc(env(safe-area-inset-top) + 32px) 24px calc(env(safe-area-inset-bottom) + 28px);
  }
  .wrap { width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 18px; min-height: calc(100dvh - 60px); }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 20px; letter-spacing: -0.02em; }
  .brand-mark {
    width: 34px; height: 34px; border-radius: 10px; background: #ff7a59; color: #1b0c07;
    display: grid; place-items: center; font-weight: 800; font-size: 15px;
  }
  .intro { display: flex; flex-direction: column; gap: 10px; }
  h1 { margin: 0; font-size: 30px; font-weight: 800; line-height: 1.1; letter-spacing: -0.02em; }
  p { margin: 0; font-size: 15px; line-height: 1.5; color: #c9c2db; }
  .pin-form { display: flex; flex-direction: column; gap: 14px; }
  .pin-boxes { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
  .pin-box {
    width: 100%; min-width: 0; height: 60px; border-radius: 12px; text-align: center;
    font-family: inherit; font-size: 26px; font-weight: 800; padding: 0;
    background: #1a1626; color: #f5f2fb; border: 2px solid #2f2843; outline: none; caret-color: #ff7a59;
  }
  .pin-box.filled { border-color: #3d3456; }
  .pin-box:focus { border-color: #ff7a59; }
  .pin-btn {
    width: 100%; min-height: 52px; border-radius: 14px; border: none;
    background: #ff7a59; color: #1b0c07; font-family: inherit; font-size: 16px; font-weight: 700; cursor: pointer;
  }
  .pin-btn:disabled { opacity: 0.55; }
  .pin-btn:focus-visible { outline: 2px solid #ffa58c; outline-offset: 2px; }
  .pin-err { margin: 0; font-size: 13.5px; color: #ff8fb0; min-height: 18px; }
  .host-card {
    display: flex; gap: 12px; align-items: center; padding: 14px; border-radius: 14px;
    background: #1a1626; border: 1px solid #2f2843;
  }
  .host-dot { width: 10px; height: 10px; border-radius: 5px; background: #3dd6c3; flex: 0 0 auto; }
  .host-txt { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .host-txt strong { font-size: 14px; font-weight: 600; }
  .host-txt span { font-size: 12px; color: #aaa3bf; overflow-wrap: anywhere; }
  .tip { margin-top: auto; font-size: 12px; line-height: 1.5; color: #aaa3bf; }
</style>
</head>
<body>
  <main class="wrap" aria-label="Appairage TV2026">
    <div class="brand"><span class="brand-mark" aria-hidden="true">TV</span><span>TV2026</span></div>
    <div class="intro">
      <h1>Connecter ce téléphone</h1>
      <p>${msg}</p>
    </div>
    <form class="pin-form" id="pinForm" autocomplete="off" novalidate>
      <div class="pin-boxes" id="pinBoxes" role="group" aria-label="Code PIN à 6 chiffres">
        <input class="pin-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" aria-label="Chiffre 1" />
        <input class="pin-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" aria-label="Chiffre 2" />
        <input class="pin-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" aria-label="Chiffre 3" />
        <input class="pin-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" aria-label="Chiffre 4" />
        <input class="pin-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" aria-label="Chiffre 5" />
        <input class="pin-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" aria-label="Chiffre 6" />
      </div>
      <button class="pin-btn" id="pinBtn" type="submit">Connecter cet appareil</button>
    </form>
    <div class="pin-err" id="pinErr" role="alert"></div>
    <div class="host-card">
      <span class="host-dot" aria-hidden="true"></span>
      <div class="host-txt"><strong>PC TV2026 joignable</strong><span id="hostTxt"></span></div>
    </div>
    <p class="tip">Astuce : ajoutez TV2026 à l’écran d’accueil (Partager › Sur l’écran d’accueil) pour l’ouvrir comme une app.</p>
  </main>
<script${nonceAttr}>
const f = document.getElementById('pinForm');
const boxes = Array.prototype.slice.call(document.querySelectorAll('.pin-box'));
const btn = document.getElementById('pinBtn');
const err = document.getElementById('pinErr');
const hostTxt = document.getElementById('hostTxt');
if (hostTxt) hostTxt.textContent = location.host;
const readPin = () => boxes.map((b) => b.value).join('');
const paint = () => boxes.forEach((b) => b.classList.toggle('filled', Boolean(b.value)));
const fillFrom = (start, digits) => {
  let i = start;
  for (const d of digits) {
    if (i >= boxes.length) break;
    boxes[i].value = d;
    i++;
  }
  paint();
  boxes[Math.min(i, boxes.length - 1)].focus();
};
boxes.forEach((box, idx) => {
  box.addEventListener('input', () => {
    const digits = box.value.replace(/[^0-9]/g, '');
    box.value = '';
    if (!digits) { paint(); return; }
    fillFrom(idx, digits.slice(0, boxes.length - idx));
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !box.value && idx > 0) {
      e.preventDefault();
      boxes[idx - 1].value = '';
      boxes[idx - 1].focus();
      paint();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      boxes[idx - 1].focus();
    } else if (e.key === 'ArrowRight' && idx < boxes.length - 1) {
      boxes[idx + 1].focus();
    }
  });
  box.addEventListener('focus', () => { try { box.select(); } catch {} });
});
f.onsubmit = async (e) => {
  e.preventDefault();
  const pin = readPin().trim();
  if (!/^[0-9]{6}$/.test(pin)) { err.textContent = 'Saisissez les 6 chiffres affichés dans TV2026.'; return; }
  btn.disabled = true;
  err.textContent = '';
  try {
    const r = await fetch('/pair-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      err.textContent = data.error || 'Code PIN incorrect.';
      btn.disabled = false;
      return;
    }
    location.replace('/');
  } catch {
    err.textContent = 'PC injoignable — vérifiez le Wi-Fi et que TV2026 est ouvert.';
    btn.disabled = false;
  }
};
</script>
</body>
</html>`
}

/** Full interactive mobile remote + catalogue + iPhone player PWA. */
export function renderMobileAppHtml(cspNonce?: string): string {
  const nonceAttr = cspNonce ? ` nonce="${escapeHtml(cspNonce)}"` : ''
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<meta name="theme-color" content="#100d18" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="apple-mobile-web-app-title" content="TV2026" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<title>TV2026</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #100d18;
    --surface: #1a1626;
    --surface-2: #241e35;
    --border: #2f2843;
    --border-2: #3d3456;
    --text: #f5f2fb;
    --text-2: #c9c2db;
    --muted: #aaa3bf;
    --accent: #ff7a59;
    --on-accent: #1b0c07;
    --accent-text: #ffa58c;
    --accent-soft: rgba(255,122,89,0.14);
    --teal: #3dd6c3;
    --teal-2: #5fe3d2;
    --teal-soft: rgba(61,214,195,0.13);
    --butter: #ffd36e;
    --butter-soft: rgba(255,211,110,0.13);
    --pink: #ff5c8a;
    --pink-2: #ff8fb0;
    --pink-soft: rgba(255,92,138,0.14);
    --phone: var(--teal);
    --phone-soft: var(--teal-soft);
    --danger: var(--pink);
    --danger-soft: var(--pink-soft);
    --ok: var(--teal);
    --app-h: 100dvh;
    --chevron: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 4.2L6 7.8l3.5-3.6' stroke='%23aaa3bf' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3C/svg%3E");
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; padding: 0; height: var(--app-h); overflow: hidden;
    overscroll-behavior: none;
    background: var(--bg); color: var(--text);
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body { display: flex; flex-direction: column; max-width: 520px; margin: 0 auto; }
  body.kbd-open .mini, body.kbd-open .tabbar { display: none !important; }
  h1, h2, h3, .sheet-head-title, .player-title, .guide-title { letter-spacing: -0.02em; }
  button {
    font-family: inherit; cursor: pointer; color: inherit; border: none; background: none;
    touch-action: manipulation; -webkit-user-select: none; user-select: none;
  }
  button:disabled { opacity: 0.45; cursor: not-allowed; }
  button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible {
    outline: 2px solid var(--accent-text); outline-offset: 2px;
  }
  a { color: var(--accent-text); }
  input, select { font-family: inherit; color: inherit; font-size: 16px; }
  select {
    -webkit-appearance: none; appearance: none;
    background-image: var(--chevron);
    background-repeat: no-repeat;
    background-position: right 10px center;
    padding-right: 28px !important;
  }
  svg.ico { width: 22px; height: 22px; flex-shrink: 0; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }

  /* Header: brand + connection, persistent "Pilote" indicator, refresh / power */
  .header {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    padding: calc(env(safe-area-inset-top) + 8px) 12px 8px; flex-shrink: 0;
  }
  .brand {
    display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 18px;
    letter-spacing: -0.02em; flex: 1 1 auto; min-width: 0; overflow: hidden;
    min-height: 44px; padding: 0 4px; border-radius: 12px;
  }
  .brand-name { flex-shrink: 0; }
  .brand:active { background: var(--surface); }
  .brand-mark {
    width: 30px; height: 30px; border-radius: 9px; flex-shrink: 0;
    background: var(--accent); color: var(--on-accent);
    display: grid; place-items: center; font-size: 13px; font-weight: 800;
  }
  .a2hs-tip {
    display: none; align-items: center; justify-content: space-between; gap: 8px;
    padding: 8px 4px 8px 12px; margin-bottom: 10px; border-radius: 14px;
    background: var(--surface); border: 1px solid var(--border);
    font-size: 12.5px; line-height: 1.4; color: var(--muted);
  }
  .a2hs-tip strong { color: var(--text-2); }
  .a2hs-tip.show { display: flex; }
  .a2hs-tip button {
    width: 44px; height: 44px; flex-shrink: 0; border-radius: 10px;
    display: grid; place-items: center; color: var(--muted); font-size: 15px;
  }
  .dot { width: 8px; height: 8px; border-radius: 999px; background: var(--teal); flex-shrink: 0; }
  .dot.off { background: var(--pink); }
  .status-txt { display: none; min-width: 0; font-size: 12px; font-weight: 600; color: var(--pink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dot.off + .status-txt { display: inline; }
  .header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
  .pilot-pill {
    display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px;
    border-radius: 999px; background: var(--surface); border: 1px solid var(--border-2);
    font-size: 13px; font-weight: 600; color: var(--text); white-space: nowrap;
  }
  .pilot-pill:active { background: var(--surface-2); }
  .icon-btn {
    width: 44px; height: 44px; flex-shrink: 0; border-radius: 12px;
    background: var(--surface); border: 1px solid var(--border);
    display: grid; place-items: center; font-size: 18px; color: var(--text-2); transition: transform 0.1s;
  }
  .icon-btn:active { transform: scale(0.92); }
  .icon-btn.power { color: var(--pink-2); }
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  .spinning { display: inline-block; animation: spin 1s linear infinite; }
  @media (max-width: 379px) { .brand-name { display: none; } }

  /* Persistent panels */
  .panels { flex: 1; min-height: 0; position: relative; display: flex; flex-direction: column; }
  .panel {
    display: none; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch; padding: 4px 16px 16px;
  }
  .panel.active { display: block; }
  .panel.panel-flex.active { display: flex; flex-direction: column; }
  body.sheet-open .panel { overflow: hidden; }

  /* Browse persistent header */
  .browse-top { margin-bottom: 10px; }
  .search-wrap { position: relative; margin-bottom: 10px; }
  .search-input {
    width: 100%; height: 50px; border-radius: 14px;
    background: var(--surface); border: 2px solid var(--border);
    padding: 0 46px 0 44px; font-size: 17px; outline: none; color: var(--text);
  }
  .search-input::placeholder { color: var(--muted); }
  .search-input:focus { border-color: var(--accent); }
  .search-ico { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none; display: flex; }
  .search-ico svg { width: 20px; height: 20px; }
  .search-input:focus ~ .search-ico, .search-wrap:focus-within .search-ico { color: var(--accent); }
  .search-clear {
    position: absolute; right: 3px; top: 3px; width: 44px; height: 44px; border-radius: 12px;
    color: var(--muted); display: none; place-items: center; font-size: 15px;
  }
  .search-clear.visible { display: grid; }

  /* Playback screen selector ("Lire sur" TV / PC / phone) */
  .seg-label { font-size: 12px; font-weight: 600; color: var(--muted); margin: 0 0 6px 2px; }
  .target-seg {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px;
    padding: 4px; border-radius: 14px; margin-bottom: 10px;
    background: var(--surface); border: 1px solid var(--border);
  }
  .target-btn {
    min-height: 44px; border-radius: 10px; font-size: 13.5px; font-weight: 600;
    color: var(--text-2); display: flex; align-items: center; justify-content: center; gap: 6px;
    padding: 0 4px; white-space: nowrap; transition: background 0.15s, color 0.15s;
  }
  .target-btn.active-samsung, .target-btn.active-pc, .target-btn.active-phone {
    background: var(--accent); color: var(--on-accent);
  }
  .tv-dot {
    width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;
    background: var(--border-2); transition: background 0.2s;
  }
  .tv-dot.online { background: var(--teal); }
  .target-btn.active-samsung .tv-dot { background: rgba(27,12,7,0.35); }
  .target-btn.active-samsung .tv-dot.online { background: var(--on-accent); }

  /* Section chips (horizontal scroll, one-handed) */
  .pills {
    display: flex; gap: 8px; margin: 0 -16px 4px; padding: 0 16px 4px;
    overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch;
  }
  .pills::-webkit-scrollbar { display: none; }
  .pill {
    flex: 0 0 auto; min-height: 44px; padding: 0 16px; border-radius: 999px;
    font-size: 14px; font-weight: 500; white-space: nowrap;
    background: transparent; border: 1px solid var(--border-2); color: var(--text-2);
    display: flex; align-items: center;
  }
  .pill.active { background: var(--text); border-color: var(--text); color: var(--bg); font-weight: 600; }

  /* Guide TV search cards */
  .guide-list { display: flex; flex-direction: column; gap: 10px; }
  .guide-card {
    background: var(--surface); border: 1px solid var(--border); border-radius: 16px;
    padding: 12px 14px; display: flex; flex-direction: column; gap: 7px;
  }
  .guide-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .guide-live-pill {
    font-size: 11px; font-weight: 700; letter-spacing: 0.06em; padding: 3px 8px; border-radius: 999px;
    background: var(--pink-soft); color: var(--pink-2);
  }
  .guide-time { font-size: 12px; font-weight: 600; color: var(--accent-text); }
  .guide-title { font-size: 16px; font-weight: 700; line-height: 1.3; overflow-wrap: break-word; }
  .guide-desc {
    font-size: 13px; color: var(--muted); line-height: 1.45;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .guide-prog { height: 3px; border-radius: 99px; background: var(--border); overflow: hidden; }
  .guide-prog-fill { height: 100%; background: var(--pink); }
  .guide-channels { display: flex; flex-direction: column; gap: 6px; margin-top: 2px; }
  .guide-chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 16px 0; }
  .guide-chip {
    min-height: 44px; padding: 0 16px; border-radius: 999px; font-size: 14px; font-weight: 500;
    background: transparent; border: 1px solid var(--border-2); color: var(--text-2);
  }
  .guide-chip:active { background: var(--accent-soft); border-color: var(--accent); }
  .guide-cta {
    width: 100%; min-height: 48px; border-radius: 14px; padding: 10px 14px; margin-bottom: 12px;
    background: var(--surface); border: 1px solid var(--border-2);
    color: var(--accent-text); font-size: 14px; font-weight: 600; text-align: left;
  }
  .guide-cta:active { background: var(--surface-2); }

  /* Remote: "Appareil piloté" segmented control */
  .pilot-seg {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; width: 100%;
    padding: 4px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border);
  }
  .pilot-seg button {
    min-height: 44px; border-radius: 10px; font-size: 14px; color: var(--text-2);
    display: flex; align-items: center; justify-content: center; gap: 8px;
  }
  .pilot-seg button[aria-checked="true"] { background: var(--text); color: var(--bg); font-weight: 600; }
  .pilot-note { font-size: 12.5px; color: var(--pink-2); text-align: center; min-height: 0; margin-top: -2px; }
  .pilot-note:empty { display: none; }
  .player-switch {
    display: grid; grid-template-columns: 1fr 1fr; gap: 4px; width: 100%;
    padding: 4px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border);
  }
  .player-switch button {
    min-height: 44px; border-radius: 10px; font-size: 14px; font-weight: 500; color: var(--text-2);
  }
  .player-switch button.active { background: var(--text); color: var(--bg); font-weight: 600; }

  /* Filters bar (16px selects >= 44px tall) */
  .cat-bar { display: grid; grid-template-columns: 1.2fr 1fr; gap: 8px; margin-bottom: 10px; }
  .cat-select, .sort-select {
    width: 100%; min-width: 0; min-height: 44px; border-radius: 12px; padding: 0 12px;
    background-color: var(--surface); border: 1px solid var(--border-2); font-size: 16px; outline: none;
  }

  .sub-lbl {
    font-size: 12px; color: var(--muted); margin: 14px 0 8px; font-weight: 600;
    letter-spacing: 0.1em; text-transform: uppercase;
  }
  .refresh-banner {
    display: none; align-items: center; justify-content: space-between; gap: 8px;
    padding: 6px 6px 6px 14px; margin-bottom: 10px; border-radius: 14px;
    background: var(--surface); border: 1px solid var(--border-2); font-size: 13px;
  }
  .refresh-banner.show { display: flex; }
  .refresh-banner button {
    min-height: 44px; padding: 0 14px; border-radius: 10px;
    background: var(--accent); color: var(--on-accent); font-weight: 600; font-size: 13px;
  }

  /* 3-column poster grid */
  .poster-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 10px; }
  .card {
    background: transparent; border: 0; border-radius: 12px;
    overflow: visible; text-align: left; display: flex; flex-direction: column; gap: 6px; padding: 0;
  }
  .card:active { transform: scale(0.97); }
  .poster-box { position: relative; aspect-ratio: 2/3; background: var(--surface-2); border-radius: 12px; overflow: hidden; }
  .poster-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .poster-fallback {
    width: 100%; height: 100%; display: flex; align-items: flex-end; padding: 8px; text-align: left;
    background: linear-gradient(160deg, #3b2a5c, #1d1630); color: var(--text);
    font-weight: 800; font-size: 13px; line-height: 1.15; letter-spacing: -0.02em;
  }
  .tag-tl {
    position: absolute; top: 6px; left: 6px; font-size: 10.5px; font-weight: 600;
    padding: 2px 6px; border-radius: 6px; background: var(--bg); color: var(--teal-2);
  }
  .tag-tr {
    position: absolute; top: 6px; right: 6px; font-size: 10.5px; font-weight: 600;
    padding: 2px 6px; border-radius: 6px; background: var(--bg); color: var(--butter);
  }
  .prog-track { position: absolute; left: 6px; right: 6px; bottom: 6px; height: 4px; border-radius: 2px; background: var(--bg); }
  .prog-fill { height: 100%; border-radius: 2px; background: var(--accent); }
  .card-info { padding: 0 2px; }
  .card-title {
    font-size: 12.5px; font-weight: 600; line-height: 1.25;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    overflow-wrap: break-word;
  }
  .card-sub { font-size: 11px; color: var(--muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* Live / Episode rows with inline drawer (all targets >= 44px) */
  .live-list, .ep-list { display: flex; flex-direction: column; gap: 8px; }
  .row-wrap {
    background: var(--surface); border: 1px solid var(--border); border-radius: 14px; overflow: hidden;
  }
  .row-wrap.in-sheet { background: var(--surface-2); border-color: var(--border-2); }
  .row-head { display: flex; align-items: stretch; }
  .live-row {
    flex: 1; min-width: 0; min-height: 60px; display: flex; align-items: center; gap: 12px;
    padding: 8px 12px; text-align: left;
  }
  .live-row:active { background: var(--surface-2); }
  .live-logo {
    width: 44px; height: 44px; border-radius: 10px; background: var(--border); flex-shrink: 0;
    display: grid; place-items: center; overflow: hidden; font-size: 11px; font-weight: 700; color: var(--text);
  }
  .live-logo img { max-width: 88%; max-height: 80%; object-fit: contain; }
  .live-meta { flex: 1; min-width: 0; }
  .live-name { font-size: 14.5px; font-weight: 600; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .live-cat { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
  .ep-row {
    flex: 1; min-width: 0; min-height: 52px; display: flex; align-items: center; justify-content: space-between;
    gap: 8px; padding: 10px 12px; text-align: left; font-size: 14px; line-height: 1.3;
  }
  .ep-row:active { background: rgba(255,255,255,0.04); }
  .ep-title { flex: 1; min-width: 0; overflow-wrap: break-word; }
  .ep-meta-tags { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .mode-tag {
    font-size: 11px; font-weight: 600; padding: 4px 8px; border-radius: 999px; white-space: nowrap;
    background: var(--accent-soft); color: var(--accent-text);
  }
  .mode-tag.phone { background: var(--teal-soft); color: var(--teal-2); }
  .mode-tag.ok { background: var(--teal-soft); color: var(--teal-2); }
  .more-btn {
    width: 48px; min-height: 48px; flex-shrink: 0;
    display: grid; place-items: center; font-size: 18px; color: var(--muted);
    border-left: 1px solid var(--border);
  }
  .more-btn:active, .more-btn.open { background: var(--surface-2); color: var(--text); }
  .row-drawer {
    display: none; gap: 6px; padding: 8px; border-top: 1px solid var(--border);
    background: rgba(16,13,24,0.5); flex-wrap: wrap;
  }
  .row-drawer.open { display: flex; }
  .act-mini {
    flex: 1; min-width: 84px; min-height: 44px; padding: 0 8px; border-radius: 12px;
    font-size: 13px; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 4px;
    background: transparent; border: 1px solid var(--border-2); color: var(--text); white-space: nowrap;
  }
  .act-mini.tv { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .act-mini.phone { background: var(--teal-soft); border-color: rgba(61,214,195,0.4); color: var(--teal-2); }
  .act-mini.vlc { color: var(--text-2); }
  .act-mini.done { background: var(--teal-soft); border-color: rgba(61,214,195,0.4); color: var(--teal-2); }

  .load-more {
    width: 100%; min-height: 48px; margin-top: 14px; padding: 11px; border-radius: 14px;
    background: transparent; border: 1px solid var(--border-2);
    font-size: 14px; font-weight: 600; color: var(--text);
  }

  /* D-Pad remote (zero-scroll, one-handed) */
  .remote-wrap {
    flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: space-evenly;
    gap: 12px; padding: 4px 0; min-height: 0;
  }
  .remote-wrap > .pilot-seg, .remote-wrap > .quick-row, .remote-wrap > .tv-send-box, .remote-wrap > .vol-pill { max-width: 360px; }
  .dpad {
    width: clamp(184px, 31dvh, 240px); height: clamp(184px, 31dvh, 240px);
    border-radius: 999px; position: relative; flex-shrink: 0;
    background: var(--surface); border: 1px solid var(--border);
    touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
  }
  .dpad-btn {
    position: absolute; width: 27%; height: 27%; min-width: 48px; min-height: 48px; border-radius: 999px;
    display: grid; place-items: center; color: var(--text);
    --tx: 0px; --ty: 0px;
    transform: translate(var(--tx), var(--ty));
    touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
  }
  .dpad-btn svg { width: 24px; height: 24px; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
  .dpad-btn:active { background: var(--surface-2); transform: translate(var(--tx), var(--ty)) scale(0.92); }
  .dpad-up { top: 3%; left: 50%; --tx: -50%; }
  .dpad-down { bottom: 3%; left: 50%; --tx: -50%; }
  .dpad-left { left: 3%; top: 50%; --ty: -50%; }
  .dpad-right { right: 3%; top: 50%; --ty: -50%; }
  .dpad-ok {
    position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 35%; height: 35%; border-radius: 999px;
    background: var(--accent); color: var(--on-accent); font-weight: 700; font-size: 17px;
    touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
  }
  .dpad-ok:active { transform: translate(-50%, -50%) scale(0.93); }
  .quick-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; width: 100%; }
  .quick-btn {
    min-height: 52px; background: transparent; border: 1px solid var(--border-2); border-radius: 14px;
    padding: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    font-size: 13px; font-weight: 500; color: var(--text);
  }
  .quick-btn .q-ico { font-size: 17px; line-height: 1; color: var(--text-2); }
  .quick-btn.active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-text); }
  .quick-btn:active { background: var(--surface); transform: scale(0.96); }
  .tv-send-box { display: none; gap: 8px; width: 100%; }
  .tv-send-box.open { display: flex; }
  .tv-send-box input {
    flex: 1; min-width: 0; height: 48px; border-radius: 12px; padding: 0 14px;
    background: var(--surface); border: 2px solid var(--border); font-size: 16px; outline: none;
  }
  .tv-send-box input:focus { border-color: var(--accent); }
  .tv-send-box button { min-width: 56px; min-height: 48px; padding: 0 16px; border-radius: 12px; background: var(--accent); color: var(--on-accent); font-size: 14px; font-weight: 700; }
  .vol-pill { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: 100%; }
  .vol-pill button {
    min-height: 48px; font-size: 14px; font-weight: 500; border-radius: 12px;
    background: var(--surface); border: 1px solid var(--border-2);
  }
  .vol-pill button:active { background: var(--surface-2); }
  .vol-note { font-size: 11.5px; color: var(--muted); margin-top: -6px; }

  /* Player tab (TV / PC playback controls) */
  .player-wrap { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 8px 0 4px; }
  .badge {
    display: inline-block; font-size: 12px; padding: 4px 10px; border-radius: 999px;
    background: var(--accent-soft); color: var(--accent-text); font-weight: 600;
  }
  .badge-ok { background: var(--teal-soft); color: var(--teal-2); }
  .badge-gold { background: var(--butter-soft); color: var(--butter); }
  .badge-live { background: var(--pink-soft); color: var(--pink-2); }
  .player-title {
    font-size: 22px; font-weight: 800; text-align: center; line-height: 1.15;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .player-meta { font-size: 13px; color: var(--muted); text-align: center; margin-top: -4px; }
  .seek-wrap { width: 100%; }
  /* Custom 44px touch sliders */
  .range {
    -webkit-appearance: none; appearance: none;
    width: 100%; height: 44px; background: transparent; cursor: pointer; touch-action: pan-x;
    margin: 0; accent-color: var(--accent);
  }
  .range::-webkit-slider-runnable-track { height: 4px; border-radius: 999px; background: var(--border-2); }
  .range::-webkit-slider-thumb {
    -webkit-appearance: none; appearance: none;
    width: 22px; height: 22px; border-radius: 999px;
    background: var(--accent); border: 3px solid var(--bg); margin-top: -9px;
  }
  .range::-moz-range-track { height: 4px; border-radius: 999px; background: var(--border-2); }
  .range::-moz-range-progress { height: 4px; border-radius: 999px; background: var(--accent); }
  .range::-moz-range-thumb { width: 18px; height: 18px; border-radius: 999px; background: var(--accent); border: 3px solid var(--bg); }
  .time-row { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); margin-top: -8px; font-variant-numeric: tabular-nums; }
  .transport { display: flex; align-items: center; justify-content: center; gap: 22px; }
  .tr-sec {
    width: 60px; height: 60px; border-radius: 999px;
    background: transparent; border: 1px solid var(--border-2); font-size: 13px; font-weight: 600;
    display: grid; place-items: center; line-height: 1.1; padding: 0 4px;
  }
  .tr-sec:active { background: var(--surface); }
  .tr-main {
    width: 72px; height: 72px; border-radius: 999px; background: var(--text); color: var(--bg);
    font-size: 24px; display: grid; place-items: center;
  }
  .tr-main:active { transform: scale(0.95); }
  .vol-row { display: flex; align-items: center; gap: 10px; width: 100%; font-size: 14px; color: var(--muted); }
  .vol-row .range { flex: 1; min-width: 0; width: auto; }
  .player-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; width: 100%; }
  .act-chip {
    min-height: 48px; padding: 8px 10px; border-radius: 12px;
    background: var(--surface); border: 1px solid var(--border-2);
    font-size: 13.5px; font-weight: 500; text-align: center;
  }
  .act-chip.active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-text); }
  .act-chip.stop { color: var(--pink-2); border-color: rgba(255,92,138,0.4); background: transparent; }
  .act-chip.stop.armed { background: var(--pink); color: var(--bg); border-color: var(--pink); font-weight: 700; }

  /* Mini-player above the tab bar */
  .mini {
    margin: 0 8px 8px; padding: 6px 6px 6px 14px; border-radius: 16px;
    background: var(--surface-2); border: 1px solid var(--border-2);
    display: flex; align-items: center; gap: 10px; flex-shrink: 0;
  }
  .mini.hidden { display: none; }
  .mini-text { flex: 1; min-width: 0; min-height: 44px; text-align: left; display: flex; flex-direction: column; justify-content: center; }
  .mini-t { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mini-s { font-size: 12px; color: var(--accent-text); }
  .mini-btn { width: 44px; height: 44px; flex-shrink: 0; border-radius: 999px; background: var(--text); color: var(--bg); display: grid; place-items: center; font-size: 16px; }

  /* 4-tab bottom bar */
  .tabbar {
    display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
    padding: 6px 6px calc(8px + env(safe-area-inset-bottom));
    background: var(--surface); border-top: 1px solid var(--border); flex-shrink: 0;
  }
  .tab {
    min-height: 52px; display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 4px; font-size: 11px; font-weight: 600; color: var(--muted); padding: 2px; border-radius: 12px;
  }
  .tab.active { color: var(--accent); }
  .tab:active { background: var(--surface-2); }

  /* 3-zone sticky Bottom Sheets */
  .backdrop {
    position: fixed; inset: 0; background: rgba(8,6,13,0.78);
    display: none; align-items: flex-end; justify-content: center; z-index: 50;
    touch-action: none;
  }
  .backdrop.open { display: flex; }
  .sheet {
    width: 100%; max-width: 520px; max-height: 88dvh;
    background: var(--surface); border-top-left-radius: 24px; border-top-right-radius: 24px;
    border: 1px solid var(--border); border-bottom: 0;
    display: flex; flex-direction: column; overflow: hidden;
    transform: translateY(0); transition: transform 0.2s cubic-bezier(0.22,1,0.36,1);
  }
  .sheet-head {
    flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 14px 12px 10px 18px; border-bottom: 1px solid var(--border);
    position: relative; touch-action: none;
  }
  .sheet-head-title {
    font-size: 17px; font-weight: 800; min-width: 0; flex: 1;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .handle-bar {
    position: absolute; top: 6px; left: 50%; transform: translateX(-50%);
    width: 40px; height: 4px; border-radius: 99px; background: var(--border-2);
  }
  .sheet-close-x {
    width: 44px; height: 44px; flex-shrink: 0; border-radius: 999px;
    background: var(--surface-2); border: 1px solid var(--border);
    display: grid; place-items: center; font-size: 16px; color: var(--text-2);
  }
  .sheet-body {
    flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch; padding: 14px 18px;
  }
  .sheet-foot {
    flex-shrink: 0; padding: 10px 18px calc(10px + env(safe-area-inset-bottom));
    border-top: 1px solid var(--border); background: var(--surface);
  }

  .btn-primary {
    width: 100%; min-height: 52px; padding: 12px; border-radius: 14px; background: var(--accent); color: var(--on-accent);
    font-weight: 700; font-size: 15px; margin-bottom: 8px;
    display: flex; align-items: center; justify-content: center; gap: 8px;
  }
  .btn-sec {
    min-height: 48px; padding: 10px 12px; border-radius: 12px; background: transparent;
    border: 1px solid var(--border-2); font-size: 14px; font-weight: 500; color: var(--text);
    display: flex; align-items: center; justify-content: center; gap: 6px;
  }
  .btn-hls {
    width: 100%; min-height: 48px; padding: 10px; border-radius: 12px; text-align: center;
    font-weight: 600; font-size: 14px;
    background: var(--teal-soft); border: 1px solid rgba(61,214,195,0.4); color: var(--teal-2);
    display: flex; align-items: center; justify-content: center; gap: 6px;
  }
  .btn-vlc {
    width: 100%; min-height: 48px; padding: 10px; border-radius: 12px; text-align: center;
    text-decoration: none; font-weight: 500; font-size: 14px;
    background: transparent; border: 1px solid var(--border-2); color: var(--text-2);
    display: flex; align-items: center; justify-content: center; gap: 6px;
  }
  .btn-primary:active, .btn-sec:active, .btn-hls:active, .btn-vlc:active { transform: scale(0.98); }
  .detail-head { display: flex; gap: 14px; margin-bottom: 14px; }
  .detail-poster { width: 88px; aspect-ratio: 2/3; border-radius: 12px; object-fit: cover; background: var(--surface-2); flex-shrink: 0; }
  .detail-meta { min-width: 0; flex: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
  .detail-meta h3 { margin: 0; font-size: 20px; font-weight: 800; line-height: 1.15; }
  .detail-meta .sub { font-size: 12.5px; color: var(--muted); line-height: 1.4; }
  .imdb-link {
    display: inline-flex; align-items: center; gap: 4px; min-height: 44px;
    font-size: 13px; font-weight: 600; padding: 0 14px; border-radius: 999px;
    background: var(--butter-soft); color: var(--butter); text-decoration: none;
  }
  .meta-line { font-size: 13.5px; color: var(--text-2); line-height: 1.5; margin: 10px 0 0; }
  .meta-line strong { color: var(--text); }
  .row-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }

  /* Phone player (HLS) sheet */
  .hls-video-box { position: relative; margin: 0 -18px 12px; overflow: hidden; background: #000; }
  .hls-video { width: 100%; max-height: 38dvh; display: block; background: #000; }
  .hls-play-overlay {
    position: absolute; inset: 0; display: none; place-items: center;
    background: rgba(16,13,24,0.55);
  }
  .hls-play-overlay.show { display: grid; }
  .hls-play-overlay button {
    min-height: 56px; padding: 0 24px; border-radius: 999px;
    background: var(--text); color: var(--bg); font-weight: 700; font-size: 15px;
  }
  .hls-note {
    margin: 0 0 10px; padding: 10px 12px; border-radius: 12px; font-size: 13px; line-height: 1.45;
    background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); text-align: center;
  }
  .hls-note.err { border-color: rgba(255,92,138,0.45); color: var(--pink-2); }
  .hls-seek-lbl { font-size: 12px; color: var(--muted); margin-bottom: 0; display: flex; justify-content: space-between; align-items: center; font-variant-numeric: tabular-nums; }
  .hls-jump-row { display: flex; gap: 8px; margin: 4px 0 12px; }
  .hls-jump-row button { flex: 1; min-height: 48px; }
  .hls-audio-row { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-size: 13px; color: var(--muted); }
  .hls-audio-row select { flex: 1; }

  .vlc-details { margin-top: 10px; font-size: 12.5px; color: var(--muted); }
  .vlc-details summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-weight: 600; color: var(--text-2); }
  .vlc-url-box {
    margin: 6px 0; padding: 8px 10px; border-radius: 10px;
    background: var(--bg); border: 1px solid var(--border);
    font-size: 11px; color: var(--muted); word-break: break-all; font-family: ui-monospace, monospace;
  }

  .ref-status {
    margin: 0 0 12px; padding: 10px 12px; border-radius: 12px; font-size: 13px; line-height: 1.45;
    background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2);
  }
  .ref-status.ok { border-color: rgba(61,214,195,0.4); color: var(--teal-2); }
  .ref-status.err { border-color: rgba(255,92,138,0.4); color: var(--pink-2); }

  .pwr-btn {
    width: 100%; min-height: 52px; padding: 12px 14px; border-radius: 14px; margin-bottom: 8px;
    background: transparent; border: 1px solid var(--border-2);
    display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 500;
  }
  .pwr-btn.sleep { background: var(--surface-2); }
  .pwr-btn.shutdown { border-color: rgba(255,92,138,0.45); color: var(--pink-2); }
  .confirm-box {
    margin: 10px 0 4px; padding: 14px; border-radius: 14px;
    background: var(--pink-soft); border: 1px solid rgba(255,92,138,0.4); text-align: center;
  }
  .confirm-box p { margin: 0 0 10px; font-size: 14px; font-weight: 600; }
  .confirm-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .btn-cancel { min-height: 48px; padding: 10px; border-radius: 12px; border: 1px solid var(--border-2); font-weight: 500; font-size: 14px; }
  .btn-confirm { min-height: 48px; padding: 10px; border-radius: 12px; background: var(--pink); color: var(--bg); font-weight: 700; font-size: 14px; }

  /* Toast pinned to TOP so it never overlaps mini-player or sheet footers */
  .toast {
    position: fixed; left: 50%; top: calc(env(safe-area-inset-top) + 10px); transform: translateX(-50%);
    background: var(--surface-2); border: 1px solid var(--border-2);
    color: var(--text); padding: 11px 16px; border-radius: 14px; font-size: 13.5px; font-weight: 500;
    z-index: 90; max-width: 92vw; text-align: center; display: none; pointer-events: none;
    box-shadow: 0 12px 32px rgba(0,0,0,0.5);
  }
  .toast.show { display: block; }
  .empty { text-align: center; color: var(--muted); font-size: 14px; padding: 36px 16px; line-height: 1.55; }
  .empty strong { color: var(--text); }
  .empty-title { display: block; color: var(--text); font-size: 18px; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 6px; }
  .loading-fade { opacity: 0.55; transition: opacity 0.15s; }
</style>
</head>
<body>
  <header class="header">
    <button type="button" class="brand" id="brandReconnect" aria-label="Reconnecter TV2026">
      <span class="brand-mark" aria-hidden="true">TV</span>
      <span class="brand-name">TV2026</span>
      <span class="dot" id="connDot"></span>
      <span class="status-txt" id="connTxt">Connecté</span>
    </button>
    <div class="header-actions">
      <button type="button" class="pilot-pill" id="pilotBtn" aria-label="Appareil piloté (toucher pour changer)"><span class="tv-dot" id="pilotDot"></span><span id="pilotTxt">Pilote : PC</span></button>
      <button class="icon-btn" id="openRefresh" aria-label="Mettre à jour les catalogues"><span id="refreshIco">↻</span></button>
      <button class="icon-btn power" id="openPower" aria-label="Alimentation du PC">⏻</button>
    </div>
  </header>

  <main class="panels">
    <!-- Tab 1: Catalogue (persistent search + target toggle + pills so iOS keyboard never drops) -->
    <section class="panel active" id="tabBrowse" aria-label="Catalogue">
      <div class="a2hs-tip" id="a2hsTip">
        <span>📲 <strong>Créer l’app sur l’iPhone :</strong> touchez <strong>Partager</strong> puis <strong>Sur l’écran d’accueil</strong>.</span>
        <button type="button" id="a2hsDismiss" aria-label="Masquer l’astuce">✕</button>
      </div>
      <div class="browse-top">
        <form class="search-wrap" id="searchForm" autocomplete="off">
          <span class="search-ico"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg></span>
          <input class="search-input" id="searchInput" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Rechercher un film, série, chaîne…" />
          <button type="button" class="search-clear" id="searchClear" aria-label="Effacer la recherche">✕</button>
        </form>
        <div class="seg-label" id="targetLbl">Lire sur…</div>
        <div class="target-seg" role="group" aria-labelledby="targetLbl">
          <button type="button" class="target-btn" id="targetSamsung" data-target="samsung"><span class="tv-dot" id="tizenDot"></span>TV</button>
          <button type="button" class="target-btn" id="targetPc" data-target="pc">PC</button>
          <button type="button" class="target-btn" id="targetPhone" data-target="phone">Ce téléphone</button>
        </div>
        <div class="pills" id="sectionPills">
          <button type="button" class="pill active" data-sec="library">Bibliothèque</button>
          <button type="button" class="pill" data-sec="movies">Films</button>
          <button type="button" class="pill" data-sec="series">Séries</button>
          <button type="button" class="pill" data-sec="live">Direct</button>
          <button type="button" class="pill" data-sec="resume">Reprendre</button>
          <button type="button" class="pill" data-sec="favorites">Favoris</button>
          <button type="button" class="pill" data-sec="guide">Guide TV</button>
        </div>
      </div>
      <div class="refresh-banner" id="refreshBanner">
        <span>Catalogue mis à jour</span>
        <button type="button" id="refreshBannerBtn">Actualiser</button>
      </div>
      <div id="browseFilters"></div>
      <div id="browseResults"></div>
    </section>

    <!-- Tab 2: D-Pad Remote (always mounted, zero vertical scroll) -->
    <section class="panel panel-flex" id="tabRemote" aria-label="Télécommande">
      <div class="remote-wrap">
        <div class="pilot-seg" role="radiogroup" aria-label="Appareil piloté">
          <button type="button" role="radio" aria-checked="true" id="pilotPc" data-pilot="pc">PC</button>
          <button type="button" role="radio" aria-checked="false" id="pilotTv" data-pilot="samsung"><span class="tv-dot" id="remoteTizenDot"></span>TV</button>
        </div>
        <div class="pilot-note" id="remoteTargetTxt" role="status"></div>
        <div class="dpad" id="dpad">
          <button type="button" class="dpad-btn dpad-up" data-nav="up" aria-label="Haut"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"></path></svg></button>
          <button type="button" class="dpad-btn dpad-down" data-nav="down" aria-label="Bas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg></button>
          <button type="button" class="dpad-btn dpad-left" data-nav="left" aria-label="Gauche"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"></path></svg></button>
          <button type="button" class="dpad-btn dpad-right" data-nav="right" aria-label="Droite"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg></button>
          <button type="button" class="dpad-ok" data-nav="ok">OK</button>
        </div>
        <div class="quick-row">
          <button type="button" class="quick-btn" data-nav="back"><span class="q-ico" aria-hidden="true">←</span>Retour</button>
          <button type="button" class="quick-btn" data-nav="home"><span class="q-ico" aria-hidden="true">⌂</span>Accueil</button>
          <button type="button" class="quick-btn" id="toggleTvKbd"><span class="q-ico" aria-hidden="true">⌨</span>Clavier TV</button>
        </div>
        <form class="tv-send-box" id="tvSearchForm">
          <input id="tvQ" type="search" enterkeyhint="send" autocomplete="off" placeholder="Envoyer un texte à la TV…" />
          <button type="submit">OK</button>
        </form>
        <div class="vol-pill" role="group" aria-label="Volume du PC">
          <button type="button" id="vDown" aria-label="Baisser le volume du PC">Vol −</button>
          <button type="button" id="vMute">🔊 Son</button>
          <button type="button" id="vUp" aria-label="Monter le volume du PC">Vol +</button>
        </div>
        <div class="vol-note">Volume du PC</div>
      </div>
    </section>

    <!-- Tab 3: TV Player controls -->
    <section class="panel" id="tabPlayer" aria-label="Lecture en cours"></section>
  </main>

  <div class="mini hidden" id="mini">
    <button type="button" class="mini-text" id="miniOpen">
      <div class="mini-t" id="miniTitle"></div>
      <div class="mini-s" id="miniSub"></div>
    </button>
    <button type="button" class="mini-btn" id="miniToggle" aria-label="Lecture / Pause">⏸</button>
  </div>

  <nav class="tabbar" aria-label="Onglets">
    <button type="button" class="tab active" data-goto="home" aria-current="page"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"></path></svg><span>Accueil</span></button>
    <button type="button" class="tab" data-goto="search"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5"></path></svg><span>Recherche</span></button>
    <button type="button" class="tab" data-goto="live"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"></path></svg><span>Direct</span></button>
    <button type="button" class="tab" data-goto="remote"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM12 6v.01M10 10h4M12 8v4"></path></svg><span>Télécommande</span></button>
  </nav>

  <!-- Detail Sheet (Movies, Series, Library, Resume Episode) -->
  <div class="backdrop" id="detailSheet">
    <div class="sheet">
      <div class="sheet-head" data-swipe-close="detailSheet">
        <div class="handle-bar"></div>
        <div class="sheet-head-title" id="detailTitle">Fiche</div>
        <button type="button" class="sheet-close-x" data-close-sheet aria-label="Fermer">✕</button>
      </div>
      <div class="sheet-body" id="detailBody"></div>
      <div class="sheet-foot" id="detailFoot" style="display:none"></div>
    </div>
  </div>

  <!-- Built-in Safari HLS Player Sheet -->
  <div class="backdrop" id="hlsSheet">
    <div class="sheet">
      <div class="sheet-head" data-swipe-close="hlsSheet">
        <div class="handle-bar"></div>
        <div class="sheet-head-title" id="hlsTitle">Lecture sur ce téléphone</div>
        <button type="button" class="sheet-close-x" data-close-sheet aria-label="Fermer">✕</button>
      </div>
      <div class="sheet-body">
        <div style="text-align:center;margin-bottom:8px"><span class="badge" id="hlsBadge">Préparation…</span></div>
        <div class="hls-note" id="hlsStatus" style="display:none"></div>
        <div class="hls-video-box">
          <video id="hlsVideo" class="hls-video" controls playsinline webkit-playsinline preload="auto"></video>
          <div class="hls-play-overlay" id="hlsPlayOverlay">
            <button type="button" id="hlsOverlayBtn">▶ Lancer la lecture</button>
          </div>
        </div>
        <div id="hlsSeekWrap" style="display:none">
          <div class="hls-seek-lbl"><span>Aller à un moment</span><span id="hlsTimeSummary">00:00 / 00:00</span></div>
          <input type="range" class="range" id="hlsSeekBar" min="0" max="1" value="0" aria-label="Position dans la vidéo" />
          <div class="hls-jump-row">
            <button type="button" class="btn-sec" id="hlsBack15">−15s</button>
            <button type="button" class="btn-sec" id="hlsFwd30">+30s</button>
          </div>
        </div>
        <div class="hls-audio-row" id="hlsAudioWrap" style="display:none">
          <span>🎵 Audio :</span>
          <select class="cat-select" id="hlsAudioSel" aria-label="Piste audio"></select>
        </div>
        <button type="button" class="btn-primary" id="hlsNextEpBtn" style="display:none;margin-bottom:8px">⏭ Épisode suivant</button>
        <button type="button" class="btn-sec" id="hlsRetryBtn" style="display:none;width:100%;margin-bottom:8px">↻ Réessayer</button>
      </div>
      <div class="sheet-foot">
        <div class="row-btns" style="margin-bottom:0">
          <button type="button" class="btn-vlc" id="hlsSwitchVlc">Ouvrir dans VLC</button>
          <button type="button" class="btn-sec" data-close-sheet>⏹ Fermer</button>
        </div>
      </div>
    </div>
  </div>

  <!-- VLC Helper Sheet -->
  <div class="backdrop" id="vlcSheet">
    <div class="sheet">
      <div class="sheet-head" data-swipe-close="vlcSheet">
        <div class="handle-bar"></div>
        <div class="sheet-head-title" id="vlcTitle">Ouvrir dans VLC</div>
        <button type="button" class="sheet-close-x" data-close-sheet aria-label="Fermer">✕</button>
      </div>
      <div class="sheet-body">
        <div style="text-align:center;margin-bottom:10px"><span class="badge" id="vlcBadge"></span></div>
        <a class="btn-vlc" id="vlcOpenLink" href="#" style="margin-bottom:8px">▶ Ouvrir dans VLC</a>
        <button type="button" class="btn-primary" id="vlcNextEpBtn" style="display:none;margin-bottom:8px">⏭ Épisode suivant dans VLC</button>
        <button type="button" class="btn-sec" style="width:100%" id="vlcCopyBtn">📋 Copier le lien réseau</button>
        <details class="vlc-details">
          <summary>Aide & lien réseau brut</summary>
          <p style="margin:4px 0 6px;line-height:1.4">
            Nécessite l’application gratuite <strong>VLC for Mobile</strong>. Si VLC ne s’ouvre pas automatiquement, collez le lien ci-dessous dans VLC → Réseau → Ouvrir un flux réseau.
          </p>
          <div class="vlc-url-box" id="vlcUrlTxt"></div>
        </details>
      </div>
      <div class="sheet-foot">
        <button type="button" class="btn-sec" style="width:100%" data-close-sheet>Fermer</button>
      </div>
    </div>
  </div>

  <!-- Refresh Sheet -->
  <div class="backdrop" id="refreshSheet">
    <div class="sheet">
      <div class="sheet-head" data-swipe-close="refreshSheet">
        <div class="handle-bar"></div>
        <div class="sheet-head-title">Mettre à jour les catalogues</div>
        <button type="button" class="sheet-close-x" data-close-sheet aria-label="Fermer">✕</button>
      </div>
      <div class="sheet-body">
        <p style="margin:0 0 10px;font-size:13px;color:var(--muted);line-height:1.4">
          Récupère les nouveaux titres depuis votre fournisseur (1 connexion séquentielle).
        </p>
        <div id="refreshStatusBox" class="ref-status" style="display:none"></div>
        <button type="button" class="btn-primary" data-ref="all">↻ Tout mettre à jour</button>
        <div class="row-btns">
          <button type="button" class="btn-sec" data-ref="movie">🎬 Films</button>
          <button type="button" class="btn-sec" data-ref="series">📺 Séries</button>
        </div>
        <div class="row-btns">
          <button type="button" class="btn-sec" data-ref="live">📡 Direct (TV)</button>
          <button type="button" class="btn-sec" data-ref="guide" id="refGuideBtn">📅 Guide TV</button>
        </div>
      </div>
      <div class="sheet-foot">
        <button type="button" class="btn-sec" style="width:100%" data-close-sheet>Fermer</button>
      </div>
    </div>
  </div>

  <!-- Power Sheet -->
  <div class="backdrop" id="powerSheet">
    <div class="sheet">
      <div class="sheet-head" data-swipe-close="powerSheet">
        <div class="handle-bar"></div>
        <div class="sheet-head-title">Alimentation du PC</div>
        <button type="button" class="sheet-close-x" data-close-sheet aria-label="Fermer">✕</button>
      </div>
      <div class="sheet-body" id="powerBody">
        <button type="button" class="pwr-btn" data-pwr="quit">🚪 Quitter TV2026</button>
        <button type="button" class="pwr-btn sleep" data-pwr="sleep" id="pwrSleep">🌙 Mettre le PC en veille</button>
        <button type="button" class="pwr-btn shutdown" data-pwr="shutdown" id="pwrShutdown">⏻ Éteindre le PC</button>
        <p id="pwrHint" style="display:none;margin:4px 0 8px;font-size:12.5px;color:var(--muted);text-align:center">
          Veille et extinction disponibles uniquement sous Windows.
        </p>
        <div class="confirm-box" id="pwrConfirm" style="display:none">
          <p id="pwrConfirmTxt"></p>
          <div class="confirm-btns">
            <button type="button" class="btn-cancel" id="pwrCancel">Annuler</button>
            <button type="button" class="btn-confirm" id="pwrDo">Confirmer</button>
          </div>
        </div>
      </div>
      <div class="sheet-foot">
        <button type="button" class="btn-sec" style="width:100%" data-close-sheet>Fermer</button>
      </div>
    </div>
  </div>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>

<script${nonceAttr}>
// Clean ephemeral ?pair=... from the URL bar once iOS standalone WebClip has opened.
if (location.search && location.search.indexOf('pair=') !== -1) {
  try { history.replaceState(null, '', '/'); } catch {}
}

const isStandalonePwa = () =>
  Boolean(window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches);

const S = {
  connected: true,
  canPowerOff: false,
  hlsAvailable: false,
  guideAvailable: true,
  targetExplicit: (() => {
    try {
      const saved = localStorage.getItem('tv2026_target');
      return saved === 'samsung' || saved === 'pc' || saved === 'phone';
    } catch { return false; }
  })(),
  target: (() => {
    try {
      const saved = localStorage.getItem('tv2026_target');
      if (saved === 'samsung' || saved === 'pc' || saved === 'phone') return saved;
      return 'pc';
    } catch { return 'pc'; }
  })(),
  remoteTarget: null,
  playerView: null,
  tizen: {
    online: false,
    lastSeenAt: null,
    player: { active: false, state: 'idle', title: '', live: false, local: false, positionSecs: 0, durationSecs: 0, audioTrack: null, subtitleTrack: null }
  },
  hls: null,
  vlcNext: null,
  tab: 'browse',
  searchMode: false,
  section: 'library',
  search: '',
  searchTimer: null,
  searchRes: null,
  guideRes: null,
  guideLoading: false,
  guideError: null,
  selectedCat: '',
  sort: { movies: 'addedAt:desc', series: 'lastModified:desc', live: 'number:asc' },
  page: 1,
  browse: { categories: [], items: [], total: 0, loading: false },
  library: null,
  resume: null,
  favorites: null,
  counts: null,
  player: { state: 'idle', positionSecs: 0, durationSecs: null, volume: 100, muted: false, fullscreen: false, source: null, title: null, audioTrack: null, recording: false },
  refresh: { running: false, target: null, step: null, summary: null, error: null, finishedAt: null },
  pendingPower: null
};

const SORT_OPTIONS = {
  movies: [['addedAt:desc','Récents'],['name:asc','Titre A→Z'],['rating:desc','Mieux notés'],['year:desc','Par année']],
  series: [['lastModified:desc','Récents'],['name:asc','Titre A→Z'],['rating:desc','Mieux notées'],['year:desc','Par année']],
  live: [['number:asc','Ordre'],['name:asc','Nom A→Z']]
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtTime = (sec) => {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h > 0 ? String(h).padStart(2,'0') + ':' : '') + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
};
const fmtSize = (bytes) => {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024**3) return (bytes / 1024**3).toFixed(1).replace('.', ',') + ' Go';
  return Math.round(bytes / 1024**2) + ' Mo';
};
const fmtDur = (sec) => {
  if (!sec || sec <= 0) return '';
  const m = Math.round(sec / 60), h = Math.floor(m / 60), r = m % 60;
  return h > 0 ? h + 'h' + String(r).padStart(2, '0') : m + ' min';
};
const canNativeHls = () => {
  const v = $('hlsVideo');
  return Boolean(v && (v.canPlayType('application/vnd.apple.mpegurl') || v.canPlayType('application/x-mpegURL')));
};

let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

async function req(url, opts = {}) {
  const timeoutMs = opts.timeoutMs || 12000;
  const ctrl = new AbortController();
  const externalSignal = opts.signal;
  if (externalSignal) {
    if (externalSignal.aborted) ctrl.abort();
    else externalSignal.addEventListener('abort', () => ctrl.abort(), { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const fetchOpts = { ...opts, signal: ctrl.signal };
    delete fetchOpts.timeoutMs;
    const r = await fetch(url, fetchOpts);
    if (r.status === 401) { location.reload(); throw new Error('Appairage requis'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
    return data;
  } catch (e) {
    if (externalSignal?.aborted) throw e;
    if (e && e.name === 'AbortError') throw new Error('Délai dépassé — vérifiez le Wi-Fi et que TV2026 est ouvert.');
    if (e instanceof TypeError) throw new Error('PC injoignable — vérifiez le Wi-Fi et que TV2026 est ouvert.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
const post = (url, body, opts = {}) => req(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  ...opts
});

async function withBusy(btn, fn) {
  if (btn && btn.disabled) return;
  if (btn) btn.disabled = true;
  try { return await fn(); }
  finally { if (btn) btn.disabled = false; }
}

function isPcPlayerActive() {
  return ['loading', 'reconnecting', 'playing', 'paused'].includes(S.player.state);
}
function isSamsungPlayerActive() {
  return Boolean(S.tizen && S.tizen.online && S.tizen.player && S.tizen.player.active);
}
function getActivePlayerScreen() {
  const sOn = isSamsungPlayerActive();
  const pOn = isPcPlayerActive();
  if (sOn && pOn) return S.playerView === 'pc' ? 'pc' : 'samsung';
  if (sOn) return 'samsung';
  if (pOn) return 'pc';
  return null;
}
function isPlayerActive() {
  return getActivePlayerScreen() !== null;
}
function getRemoteNavScreen() {
  if (S.remoteTarget === 'samsung' || S.remoteTarget === 'pc') return S.remoteTarget;
  if (S.target === 'samsung' || (S.target === 'phone' && S.tizen.online)) return 'samsung';
  return 'pc';
}
function fmtGuideSlot(startSecs, endSecs) {
  const start = new Date(startSecs * 1000);
  const end = new Date(endSecs * 1000);
  const now = new Date();
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const hhmm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  let day = '';
  if (sameDay(start, now)) day = 'Aujourd’hui';
  else if (sameDay(start, tomorrow)) day = 'Demain';
  else day = start.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
  return day + ' ' + hhmm(start) + ' – ' + hhmm(end);
}

/* --- iOS visualViewport keyboard adaptation --- */
if (window.visualViewport) {
  const syncVp = () => {
    const h = Math.round(window.visualViewport.height);
    document.documentElement.style.setProperty('--app-h', h + 'px');
    const kbd = window.innerHeight - h > 140;
    document.body.classList.toggle('kbd-open', kbd);
  };
  window.visualViewport.addEventListener('resize', syncVp);
  syncVp();
}

/* --- Resilient SSE with ping watchdog + visibilitychange / pageshow / online --- */
let sse = null;
let lastSseActivity = 0;

function connectSse() {
  if (sse) {
    try { sse.close(); } catch {}
    sse = null;
  }
  const es = new EventSource('/events');
  sse = es;
  const markAlive = () => { lastSseActivity = Date.now(); if (!S.connected) { S.connected = true; updateConn(); } };
  es.onopen = markAlive;
  es.onerror = () => {
    if (sse !== es) return;
    S.connected = false;
    updateConn();
  };
  es.addEventListener('ping', markAlive);
  es.addEventListener('player', (e) => {
    markAlive();
    try {
      const prev = S.player;
      S.player = JSON.parse(e.data);
      renderMini();
      if (S.tab === 'player') renderPlayer();
      if ($('vMute')) $('vMute').textContent = S.player.muted ? '🔇 Muet' : '🔊 Son';
      // Inform user clearly if TV just took over the single IPTV connection during remote Safari HLS
      if (
        S.hls && !S.hls.local && S.hls.started &&
        S.player.source === 'stream' &&
        ['loading', 'reconnecting', 'playing'].includes(S.player.state) &&
        !(prev.source === 'stream' && ['loading', 'reconnecting', 'playing'].includes(prev.state))
      ) {
        S.hls.preemptedByTv = true;
        $('hlsStatus').style.display = 'block';
        $('hlsStatus').className = 'hls-note err';
        $('hlsStatus').textContent = 'Lecture interrompue car la TV utilise la connexion IPTV. Téléchargez cet épisode (⬇) pour regarder à deux.';
      }
    } catch {}
  });
  es.addEventListener('tizen', (e) => {
    markAlive();
    try {
      const next = JSON.parse(e.data);
      const wasOnline = Boolean(S.tizen.online);
      S.tizen = next;
      if (!S.targetExplicit && !wasOnline && S.tizen.online) {
        S.target = 'samsung';
      }
      updateTargetUi();
      renderMini();
      if (S.tab === 'player') renderPlayer();
    } catch {}
  });
  es.addEventListener('refresh', (e) => {
    markAlive();
    try {
      const wasRunning = S.refresh.running;
      S.refresh = JSON.parse(e.data);
      renderRefreshUi();
      if (wasRunning && !S.refresh.running) {
        if (S.refresh.summary) toast(S.refresh.summary);
        else if (S.refresh.error) toast(S.refresh.error);
        const browseScroll = $('tabBrowse').scrollTop;
        if (S.search.trim() || browseScroll > 200) {
          $('refreshBanner').classList.add('show');
        } else {
          void loadSection(true);
        }
      }
    } catch {}
  });
}

setInterval(() => {
  if (document.hidden) return;
  if (!sse || sse.readyState === EventSource.CLOSED || (lastSseActivity > 0 && Date.now() - lastSseActivity > 40000)) {
    connectSse();
    void loadState();
  }
}, 10000);

const onReturnForeground = () => {
  if (document.hidden) return;
  if (!sse || sse.readyState !== EventSource.OPEN || Date.now() - lastSseActivity > 25000) {
    connectSse();
  }
  void loadState();
};
document.addEventListener('visibilitychange', () => {
  stopAllDpadRepeat();
  onReturnForeground();
});
window.addEventListener('pageshow', onReturnForeground);
window.addEventListener('online', onReturnForeground);
window.addEventListener('offline', () => { S.connected = false; updateConn(); });
window.addEventListener('blur', () => stopAllDpadRepeat());

function renderRefreshUi() {
  const ico = $('refreshIco');
  if (ico) ico.className = S.refresh.running ? 'spinning' : '';
  document.querySelectorAll('[data-ref]').forEach((b) => { b.disabled = S.refresh.running; });
  const box = $('refreshStatusBox');
  if (!box) return;
  if (S.refresh.running) {
    box.style.display = 'block';
    box.className = 'ref-status';
    box.textContent = S.refresh.step || 'Mise à jour en cours…';
  } else if (S.refresh.summary || S.refresh.error) {
    box.style.display = 'block';
    box.className = 'ref-status ' + (S.refresh.error ? 'err' : 'ok');
    box.textContent = [S.refresh.summary, S.refresh.error].filter(Boolean).join(' ');
  } else {
    box.style.display = 'none';
  }
}

function updateConn() {
  $('connDot').className = 'dot' + (S.connected ? '' : ' off');
  $('connTxt').textContent = S.connected ? 'Connecté' : 'Reconnexion…';
  updateTargetUi();
}

function modeTagLabel() {
  if (S.target === 'phone') return '▶ Téléphone';
  if (S.target === 'samsung') return '▶ TV';
  return '▶ PC';
}

function updateTargetUi() {
  $('targetSamsung').className = 'target-btn' + (S.target === 'samsung' ? ' active-samsung' : '');
  $('targetPc').className = 'target-btn' + (S.target === 'pc' ? ' active-pc' : '');
  $('targetPhone').className = 'target-btn' + (S.target === 'phone' ? ' active-phone' : '');
  const tOnline = Boolean(S.tizen && S.tizen.online);
  if ($('tizenDot')) $('tizenDot').className = 'tv-dot' + (tOnline ? ' online' : '');
  if ($('remoteTizenDot')) $('remoteTizenDot').className = 'tv-dot' + (tOnline ? ' online' : '');
  const rScreen = getRemoteNavScreen();
  const pilotOk = rScreen === 'samsung' ? tOnline : S.connected;
  if ($('pilotTxt')) $('pilotTxt').textContent = 'Pilote : ' + (rScreen === 'samsung' ? 'TV' : 'PC');
  if ($('pilotDot')) $('pilotDot').className = 'tv-dot' + (pilotOk ? ' online' : '');
  if ($('pilotPc')) $('pilotPc').setAttribute('aria-checked', rScreen === 'pc' ? 'true' : 'false');
  if ($('pilotTv')) $('pilotTv').setAttribute('aria-checked', rScreen === 'samsung' ? 'true' : 'false');
  if ($('remoteTargetTxt')) {
    $('remoteTargetTxt').textContent = rScreen === 'samsung' && !tOnline
      ? 'TV hors ligne : ouvrez TV2026 sur la TV'
      : '';
  }
  const lbl = modeTagLabel();
  const cls = 'mode-tag' + (S.target === 'phone' ? ' phone' : '');
  document.querySelectorAll('.mode-tag[data-auto-mode]').forEach((el) => {
    el.textContent = lbl;
    el.className = cls;
  });
}

function setTarget(next) {
  S.target = next === 'phone' ? 'phone' : next === 'samsung' ? 'samsung' : 'pc';
  S.targetExplicit = true;
  if (S.target === 'samsung' || S.target === 'pc') S.remoteTarget = S.target;
  try { localStorage.setItem('tv2026_target', S.target); } catch {}
  updateTargetUi();
  if (S.target === 'samsung') {
    toast(S.tizen.online
      ? 'Mode TV : la lecture se lance sur votre TV'
      : 'Mode TV sélectionné (ouvrez TV2026 sur votre TV)');
  } else if (S.target === 'phone') {
    toast('Mode téléphone : la lecture s’ouvre ici');
  } else {
    toast('Mode PC : la lecture se lance sur le PC');
  }
}

async function loadState() {
  try {
    const st = await req('/api/state');
    S.player = st.player;
    if (st.tizen) {
      S.tizen = st.tizen;
      if (!S.targetExplicit && S.tizen.online) S.target = 'samsung';
    }
    if (st.refresh) S.refresh = st.refresh;
    S.canPowerOff = Boolean(st.canPowerOff);
    S.hlsAvailable = Boolean(st.hlsAvailable);
    S.guideAvailable = st.guideAvailable !== false;
    S.counts = st.counts || null;
    $('pwrSleep').disabled = !S.canPowerOff;
    $('pwrShutdown').disabled = !S.canPowerOff;
    $('pwrHint').style.display = S.canPowerOff ? 'none' : 'block';
    if ($('refGuideBtn')) $('refGuideBtn').disabled = !S.guideAvailable;
    if ($('vMute')) $('vMute').textContent = S.player.muted ? '🔇 Muet' : '🔊 Son';
    updateTargetUi();
    renderRefreshUi();
    renderMini();
    if (S.tab === 'player') renderPlayer();
  } catch (e) { toast(e.message); }
}

/* --- Section loading with race protection & incremental append --- */
let sectionReqSeq = 0;

function updateSectionPills() {
  const hasQ = Boolean(S.search.trim());
  const isGuide = S.section === 'guide';
  $('sectionPills').querySelectorAll('.pill').forEach((p) => {
    p.classList.toggle('active', (isGuide ? p.dataset.sec === 'guide' : (!hasQ && p.dataset.sec === S.section)));
  });
  const inp = $('searchInput');
  if (inp) {
    inp.placeholder = isGuide
      ? 'Rechercher un match, film, émission (Guide TV)…'
      : 'Rechercher un film, série, chaîne…';
  }
  updateNavTabs();
}

async function loadSection(resetPage = true) {
  const mySeq = ++sectionReqSeq;
  if (S.section === 'guide') {
    updateSectionPills();
    renderBrowseResults();
    return;
  }
  if (resetPage) {
    S.page = 1;
    $('refreshBanner').classList.remove('show');
    $('browseResults').classList.add('loading-fade');
  } else {
    if (S.browse.loading) return;
    S.browse.loading = true;
    const lm = $('loadMoreBtn');
    if (lm) { lm.disabled = true; lm.textContent = 'Chargement…'; }
  }
  updateSectionPills();

  try {
    if (S.section === 'library') {
      const data = await req('/api/library');
      if (mySeq !== sectionReqSeq) return;
      S.library = data;
      renderBrowseResults();
    } else if (S.section === 'resume') {
      const data = await req('/api/resume');
      if (mySeq !== sectionReqSeq) return;
      S.resume = data;
      renderBrowseResults();
    } else if (S.section === 'favorites') {
      const data = await req('/api/favorites');
      if (mySeq !== sectionReqSeq) return;
      S.favorites = data;
      renderBrowseResults();
    } else {
      const kind = S.section === 'movies' ? 'movie' : S.section === 'series' ? 'series' : 'live';
      const [sortBy, sortDir] = (S.sort[S.section] || '').split(':');
      const qs = new URLSearchParams({ kind, page: String(S.page), pageSize: '30' });
      if (S.selectedCat) qs.set('categoryId', S.selectedCat);
      if (sortBy) qs.set('sortBy', sortBy);
      if (sortDir) qs.set('sortDir', sortDir);
      const data = await req('/api/browse?' + qs.toString());
      if (mySeq !== sectionReqSeq) return;
      if (resetPage) {
        S.browse = { categories: data.categories, items: data.items, total: data.total, loading: false };
        renderBrowseResults();
      } else {
        S.browse.items = [...S.browse.items, ...data.items];
        S.browse.total = data.total;
        S.browse.loading = false;
        appendBrowseItems(data.items);
      }
    }
  } catch (e) {
    if (mySeq === sectionReqSeq) {
      S.browse.loading = false;
      toast(e.message);
      const lm = $('loadMoreBtn');
      if (lm) { lm.disabled = false; lm.textContent = 'Afficher plus (' + S.browse.items.length + ' / ' + S.browse.total + ')'; }
    }
  } finally {
    if (mySeq === sectionReqSeq) {
      $('browseResults').classList.remove('loading-fade');
    }
  }
}

window._fbPoster = (el) => {
  const d = document.createElement('div');
  d.className = 'poster-fallback';
  d.textContent = el.dataset.fb || '';
  el.replaceWith(d);
};
window._fbLogo = (el) => { el.replaceWith(document.createTextNode(el.dataset.fb || 'TV')); };
window._hideImg = (el) => { el.style.display = 'none'; };

function cardHtml(kind, item, opts = {}) {
  const badge = opts.badge || (item.local ? 'Local' : '');
  const pct = opts.progressPct || 0;
  return '<button type="button" class="card" data-kind="' + kind + '" data-id="' + item.id + '" data-lib="' + (opts.libraryId ?? '') + '">' +
    '<div class="poster-box">' +
      (item.image ? '<img src="' + esc(item.image) + '" loading="lazy" alt="" data-fb="' + esc(item.title) + '" data-fb-kind="poster" />' : '<div class="poster-fallback">' + esc(item.title) + '</div>') +
      (badge ? '<span class="tag-tl">' + esc(badge) + '</span>' : '') +
      (item.rating > 0 ? '<span class="tag-tr">★ ' + Number(item.rating).toFixed(1) + '</span>' : '') +
      (pct > 0 ? '<div class="prog-track"><div class="prog-fill" style="width:' + pct + '%"></div></div>' : '') +
    '</div>' +
    '<div class="card-info"><div class="card-title">' + esc(item.title) + '</div>' +
    '<div class="card-sub">' + esc(opts.sub || item.categoryName || (item.year ? String(item.year) : '')) + '</div></div></button>';
}

function liveRowHtml(ch) {
  const mono = String(ch.title || 'TV').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'TV';
  const modeCls = S.target === 'phone' ? ' phone' : '';
  const modeLbl = modeTagLabel();
  return '<div class="row-wrap"><div class="row-head">' +
    '<button type="button" class="live-row" data-live-id="' + ch.id + '" data-title="' + esc(ch.title) + '">' +
      '<div class="live-logo">' + (ch.image ? '<img src="' + esc(ch.image) + '" loading="lazy" alt="" data-fb="' + esc(mono) + '" data-fb-kind="logo" />' : esc(mono)) + '</div>' +
      '<div class="live-meta"><div class="live-name">' + esc(ch.title) + '</div>' +
      (ch.categoryName ? '<div class="live-cat">' + esc(ch.categoryName) + '</div>' : '') + '</div>' +
      '<span class="mode-tag' + modeCls + '" data-auto-mode="1">' + modeLbl + '</span>' +
    '</button>' +
    '<button type="button" class="more-btn" data-toggle-drawer aria-label="Plus d’options">⋯</button>' +
    '</div><div class="row-drawer">' +
      '<button type="button" class="act-mini tv" data-live-samsung="' + ch.id + '">📺 TV</button>' +
      '<button type="button" class="act-mini" data-live-pc="' + ch.id + '">🖥 PC</button>' +
      (S.hlsAvailable ? '<button type="button" class="act-mini phone" data-live-hls="' + ch.id + '" data-title="' + esc(ch.title) + '">▶ Téléphone</button>' : '') +
      '<button type="button" class="act-mini vlc" data-live-vlc="' + ch.id + '">VLC</button>' +
    '</div></div>';
}

function libOtherRowHtml(o) {
  const modeCls = S.target === 'phone' ? ' phone' : '';
  const modeLbl = modeTagLabel();
  return '<div class="row-wrap"><div class="row-head">' +
    '<button type="button" class="live-row" data-lib-primary="' + o.libraryId + '" data-title="' + esc(o.title) + '">' +
      '<div class="live-logo">🎞</div>' +
      '<div class="live-meta"><div class="live-name">' + esc(o.title) + '</div>' +
      '<div class="live-cat">' + esc(fmtSize(o.sizeBytes)) + '</div></div>' +
      '<span class="mode-tag' + modeCls + '" data-auto-mode="1">' + modeLbl + '</span>' +
    '</button>' +
    '<button type="button" class="more-btn" data-toggle-drawer aria-label="Plus d’options">⋯</button>' +
    '</div><div class="row-drawer">' +
      '<button type="button" class="act-mini tv" data-lib-samsung="' + o.libraryId + '">📺 TV</button>' +
      '<button type="button" class="act-mini" data-lib-pc="' + o.libraryId + '">🖥 PC</button>' +
      (S.hlsAvailable ? '<button type="button" class="act-mini phone" data-lib-hls="' + o.libraryId + '" data-title="' + esc(o.title) + '">▶ Téléphone</button>' : '') +
      '<button type="button" class="act-mini vlc" data-lib-vlc="' + o.libraryId + '">VLC</button>' +
    '</div></div>';
}

function guideHitHtml(hit) {
  const nowSecs = Math.floor(Date.now() / 1000);
  const pct = hit.onAir && hit.endSecs > hit.startSecs
    ? Math.max(2, Math.min(100, Math.round(((nowSecs - hit.startSecs) / (hit.endSecs - hit.startSecs)) * 100)))
    : 0;
  return '<div class="guide-card">' +
    '<div class="guide-head">' +
      (hit.onAir ? '<span class="guide-live-pill">🔴 EN DIRECT</span>' : '') +
      '<span class="guide-time">' + esc(fmtGuideSlot(hit.startSecs, hit.endSecs)) + '</span>' +
    '</div>' +
    '<div class="guide-title">' + esc(hit.title) + '</div>' +
    (hit.description ? '<div class="guide-desc">' + esc(hit.description) + '</div>' : '') +
    (hit.onAir ? '<div class="guide-prog"><div class="guide-prog-fill" style="width:' + pct + '%"></div></div>' : '') +
    '<div class="guide-channels">' + hit.channels.map(liveRowHtml).join('') + '</div>' +
  '</div>';
}

function bindBrowseHandlers(root) {
  root.querySelectorAll('[data-toggle-drawer]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => {
      const wrap = b.closest('.row-wrap');
      const drawer = wrap?.querySelector('.row-drawer');
      if (!drawer) return;
      const open = drawer.classList.toggle('open');
      b.classList.toggle('open', open);
    };
  });
  root.querySelectorAll('[data-live-id]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void playByTarget({ type: 'live', id: Number(b.dataset.liveId) }, { titleHint: b.dataset.title, btn: b });
  });
  root.querySelectorAll('[data-live-samsung]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void withBusy(b, () => triggerPlay({ type: 'live', id: Number(b.dataset.liveSamsung) }, 'samsung'));
  });
  root.querySelectorAll('[data-live-pc]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void withBusy(b, () => triggerPlay({ type: 'live', id: Number(b.dataset.livePc) }, 'pc'));
  });
  root.querySelectorAll('[data-live-hls]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void watchInSafari({ type: 'live', id: Number(b.dataset.liveHls) }, { titleHint: b.dataset.title });
  });
  root.querySelectorAll('[data-live-vlc]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void withBusy(b, () => watchInVlc({ type: 'live', id: Number(b.dataset.liveVlc) }));
  });
  root.querySelectorAll('[data-lib-primary]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void playByTarget({ type: 'library', id: Number(b.dataset.libPrimary) }, { titleHint: b.dataset.title, btn: b });
  });
  root.querySelectorAll('[data-lib-samsung]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void withBusy(b, () => triggerPlay({ type: 'library', id: Number(b.dataset.libSamsung) }, 'samsung'));
  });
  root.querySelectorAll('[data-lib-pc]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void withBusy(b, () => triggerPlay({ type: 'library', id: Number(b.dataset.libPc) }, 'pc'));
  });
  root.querySelectorAll('[data-lib-hls]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void watchInSafari({ type: 'library', id: Number(b.dataset.libHls) }, { titleHint: b.dataset.title });
  });
  root.querySelectorAll('[data-lib-vlc]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void withBusy(b, () => watchInVlc({ type: 'library', id: Number(b.dataset.libVlc) }));
  });
  root.querySelectorAll('[data-guide-jump]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => {
      const q = b.dataset.guideJump || '';
      S.section = 'guide';
      S.search = q;
      $('searchInput').value = q;
      $('searchClear').classList.toggle('visible', Boolean(q));
      if (q.trim().length >= 2) void runGuideSearch(q.trim());
      else renderBrowseResults();
    };
  });
  root.querySelectorAll('[data-guide-refresh]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.onclick = () => void withBusy(b, async () => {
      try {
        const r = await post('/api/refresh', { target: 'guide' });
        if (r.refresh) S.refresh = r.refresh;
        renderRefreshUi();
        toast('Mise à jour du guide TV lancée…');
      } catch (e) { toast(e.message); }
    });
  });
  root.querySelectorAll('.card').forEach((c) => {
    if (c.dataset.bound) return;
    c.dataset.bound = '1';
    c.onclick = () => {
      const kind = c.dataset.kind, id = Number(c.dataset.id);
      if (kind === 'library-movie') openLibraryMovie(id);
      else if (kind === 'library-series') openLibrarySeries(id);
      else if (kind === 'movie') void openMovieDetail(id);
      else if (kind === 'series') void openSeriesDetail(id);
      else if (kind === 'resume-ep') {
        const hit = S.resume?.items.find((x) => x.kind === 'series' && x.id === id);
        if (hit?.seriesId) openResumeEpisodeSheet(hit);
      }
    };
  });
}

function renderBrowseResults() {
  updateSectionPills();
  const q = S.search.trim();
  const filtersEl = $('browseFilters');
  const resEl = $('browseResults');

  if (S.section === 'guide') {
    filtersEl.innerHTML = '';
    if (!q || q.length < 2) {
      resEl.innerHTML = '<div class="empty">' +
        '<div style="font-size:32px;margin-bottom:8px">📅</div>' +
        '<strong style="color:var(--text);font-size:15px">Recherche dans le Guide TV</strong><br/>' +
        'Tapez un match, un film ou une émission dans la barre ci-dessus pour trouver sur quelle chaîne il passe.' +
        '<div class="guide-chips">' +
          ['Football', 'Champions League', 'Journal', 'Film'].map((ex) => '<button type="button" class="guide-chip" data-guide-jump="' + esc(ex) + '">' + esc(ex) + '</button>').join('') +
        '</div>' +
        '<button type="button" class="btn-sec" style="max-width:240px;margin:6px auto 0" data-guide-refresh="1">↻ Actualiser le guide TV</button>' +
      '</div>';
      bindBrowseHandlers(resEl);
      return;
    }
    if (S.guideLoading) {
      resEl.innerHTML = '<div class="empty">Recherche dans le guide TV…<br/><span style="font-size:12px">(peut prendre quelques secondes si le guide se met à jour)</span></div>';
      return;
    }
    if (S.guideError) {
      resEl.innerHTML = '<div class="empty">' + esc(S.guideError) + '<br/><br/><button type="button" class="btn-sec" style="max-width:220px;margin:0 auto" data-guide-jump="' + esc(q) + '">Réessayer</button></div>';
      bindBrowseHandlers(resEl);
      return;
    }
    const g = S.guideRes;
    if (!g || !g.hits.length) {
      const meta = g && g.guideProgrammes > 0 ? '<br/><span style="font-size:12px">' + g.guideProgrammes + ' programmes indexés</span>' : '';
      resEl.innerHTML = '<div class="empty">Aucun programme trouvé pour « ' + esc(q) + ' ».' + meta + '<br/><br/><button type="button" class="btn-sec" style="max-width:240px;margin:0 auto" data-guide-refresh="1">↻ Actualiser le guide TV</button></div>';
      bindBrowseHandlers(resEl);
      return;
    }
    let html = '<div class="sub-lbl">' + g.hits.length + (g.truncated ? '+' : '') + ' programme(s) trouvé(s)' +
      (g.guideProgrammes > 0 ? ' • ' + g.guideProgrammes + ' dans le guide' : '') + '</div>';
    html += '<div class="guide-list">' + g.hits.map(guideHitHtml).join('') + '</div>';
    resEl.innerHTML = html;
    bindBrowseHandlers(resEl);
    return;
  }

  if (q) {
    filtersEl.innerHTML = '';
    const r = S.searchRes;
    if (!r) {
      resEl.innerHTML = '<div class="empty">Recherche…</div>';
      return;
    }
    const total = r.movies.length + r.series.length + r.live.length;
    let html = '';
    if (S.guideAvailable && q.length >= 2) {
      html += '<button type="button" class="guide-cta" data-guide-jump="' + esc(q) + '">📅 Chercher « ' + esc(q) + ' » dans le Guide TV →</button>';
    }
    if (!total) html += '<div class="empty">Aucun film, série ou chaîne pour « ' + esc(q) + ' ».</div>';
    if (r.live.length) html += '<div class="sub-lbl">Chaînes Direct (' + r.live.length + ')</div><div class="live-list">' + r.live.map(liveRowHtml).join('') + '</div>';
    if (r.movies.length) html += '<div class="sub-lbl">Films (' + r.movies.length + ')</div><div class="poster-grid">' + r.movies.map((m) => cardHtml('movie', m)).join('') + '</div>';
    if (r.series.length) html += '<div class="sub-lbl">Séries (' + r.series.length + ')</div><div class="poster-grid">' + r.series.map((s) => cardHtml('series', s)).join('') + '</div>';
    resEl.innerHTML = html;
    bindBrowseHandlers(resEl);
    return;
  }

  if (S.section === 'library') {
    filtersEl.innerHTML = '';
    const lib = S.library;
    if (!lib) { resEl.innerHTML = '<div class="empty">Chargement…</div>'; return; }
    if (!lib.movies.length && !lib.series.length && !lib.others.length) {
      resEl.innerHTML = '<div class="empty">Aucun fichier téléchargé dans la Bibliothèque.<br/><br/>Parcourez <strong>Films</strong>, <strong>Séries</strong> ou <strong>Direct</strong> ci-dessus.</div>';
      return;
    }
    let html = '';
    if (lib.movies.length || lib.series.length) {
      html += '<div class="poster-grid">' +
        lib.movies.map((m) => cardHtml('library-movie', { id: m.libraryId, title: m.title, image: m.image }, { libraryId: m.libraryId, badge: fmtSize(m.sizeBytes) || 'Local', progressPct: m.progressPct, sub: m.resumeSecs ? 'À ' + fmtTime(m.resumeSecs) : 'Hors-ligne' })).join('') +
        lib.series.map((s, idx) => cardHtml('library-series', { id: idx, title: s.title, image: s.image }, { badge: s.episodes.length + ' ép.', sub: fmtSize(s.totalSizeBytes) })).join('') +
        '</div>';
    }
    if (lib.others.length) {
      html += '<div class="sub-lbl">Enregistrements & autres fichiers</div><div class="live-list">' + lib.others.map(libOtherRowHtml).join('') + '</div>';
    }
    resEl.innerHTML = html;
    bindBrowseHandlers(resEl);
    return;
  }

  if (S.section === 'resume') {
    filtersEl.innerHTML = '';
    const res = S.resume;
    if (!res) { resEl.innerHTML = '<div class="empty">Chargement…</div>'; return; }
    if (!res.items.length) { resEl.innerHTML = '<div class="empty">Rien à reprendre pour le moment.</div>'; return; }
    const live = res.items.filter((i) => i.kind === 'live');
    const vod = res.items.filter((i) => i.kind !== 'live');
    let html = '';
    if (vod.length) {
      html += '<div class="poster-grid">' + vod.map((i) => cardHtml(i.kind === 'series' ? 'resume-ep' : 'movie', i, {
        progressPct: i.durationSecs > 0 ? Math.round((i.positionSecs / i.durationSecs) * 100) : 0,
        sub: 'À ' + fmtTime(i.positionSecs)
      })).join('') + '</div>';
    }
    if (live.length) html += '<div class="sub-lbl">Chaînes récentes</div><div class="live-list">' + live.map(liveRowHtml).join('') + '</div>';
    resEl.innerHTML = html;
    bindBrowseHandlers(resEl);
    return;
  }

  if (S.section === 'favorites') {
    filtersEl.innerHTML = '';
    const fav = S.favorites;
    if (!fav) { resEl.innerHTML = '<div class="empty">Chargement…</div>'; return; }
    if (!fav.movies.length && !fav.series.length && !fav.live.length) {
      resEl.innerHTML = '<div class="empty">Aucun favori enregistré.</div>';
      return;
    }
    let html = '';
    if (fav.live.length) html += '<div class="sub-lbl">Chaînes favorites</div><div class="live-list">' + fav.live.map(liveRowHtml).join('') + '</div>';
    if (fav.movies.length || fav.series.length) {
      html += '<div class="sub-lbl">Films & Séries</div><div class="poster-grid">' +
        fav.movies.map((m) => cardHtml('movie', m)).join('') +
        fav.series.map((s) => cardHtml('series', s)).join('') + '</div>';
    }
    resEl.innerHTML = html;
    bindBrowseHandlers(resEl);
    return;
  }

  // Movies / Series / Live paginated browse
  const b = S.browse;
  const sortOpts = SORT_OPTIONS[S.section] || [];
  const curSort = S.sort[S.section] || '';
  filtersEl.innerHTML = '<div class="cat-bar"><select class="cat-select" id="catSelect" aria-label="Catégorie"><option value="">Toutes (' + b.total + ')</option>' +
    b.categories.map((c) => '<option value="' + esc(c.id) + '" ' + (S.selectedCat === c.id ? 'selected' : '') + '>' + esc(c.name) + (c.count != null ? ' (' + c.count + ')' : '') + '</option>').join('') +
    '</select>' +
    (sortOpts.length ? '<select class="sort-select" id="sortSelect" aria-label="Trier">' + sortOpts.map(([v, lbl]) => '<option value="' + v + '" ' + (curSort === v ? 'selected' : '') + '>' + esc(lbl) + '</option>').join('') + '</select>' : '') +
    '</div>';
  $('catSelect').onchange = (e) => { S.selectedCat = e.target.value; void loadSection(true); };
  if ($('sortSelect')) $('sortSelect').onchange = (e) => { S.sort[S.section] = e.target.value; void loadSection(true); };

  if (!b.items.length) {
    const emptyHint = S.counts && S.counts.movies === 0 && S.counts.series === 0 && S.counts.live === 0
      ? 'Catalogue vide. Touchez <strong>↻</strong> en haut à droite pour charger vos films et séries.'
      : 'Aucun contenu dans cette catégorie.';
    resEl.innerHTML = '<div class="empty">' + emptyHint + '</div>';
    return;
  }
  let html = '';
  if (S.section === 'live') {
    html += '<div class="live-list" id="browseList">' + b.items.map(liveRowHtml).join('') + '</div>';
  } else {
    const k = S.section === 'movies' ? 'movie' : 'series';
    html += '<div class="poster-grid" id="browseList">' + b.items.map((i) => cardHtml(k, i)).join('') + '</div>';
  }
  if (b.items.length < b.total) {
    html += '<button type="button" class="load-more" id="loadMoreBtn">Afficher plus (' + b.items.length + ' / ' + b.total + ')</button>';
  }
  resEl.innerHTML = html;
  bindBrowseHandlers(resEl);
  if ($('loadMoreBtn')) $('loadMoreBtn').onclick = () => { S.page++; void loadSection(false); };
}

function appendBrowseItems(newItems) {
  const list = $('browseList');
  if (!list) { renderBrowseResults(); return; }
  const html = S.section === 'live'
    ? newItems.map(liveRowHtml).join('')
    : newItems.map((i) => cardHtml(S.section === 'movies' ? 'movie' : 'series', i)).join('');
  list.insertAdjacentHTML('beforeend', html);
  bindBrowseHandlers(list);
  const lm = $('loadMoreBtn');
  if (lm) {
    if (S.browse.items.length < S.browse.total) {
      lm.disabled = false;
      lm.textContent = 'Afficher plus (' + S.browse.items.length + ' / ' + S.browse.total + ')';
    } else {
      lm.remove();
    }
  }
}

/* --- Playback routing (respects global target: Samsung TV vs PC vs iPhone) --- */
async function playByTarget(payload, opts = {}) {
  if (S.target === 'phone') {
    if (S.hlsAvailable && canNativeHls()) {
      await watchInSafari(payload, opts);
    } else {
      await withBusy(opts.btn, () => watchInVlc(payload, opts));
    }
    return;
  }
  await withBusy(opts.btn, () => triggerPlay(payload, S.target));
}

async function triggerPlay(payload, screenTarget) {
  const tgt = screenTarget === 'samsung' ? 'samsung' : screenTarget === 'pc' ? 'pc' : (S.target === 'samsung' ? 'samsung' : 'pc');
  try {
    const r = await post('/api/play', { ...payload, target: tgt });
    closeSheets();
    S.playerView = tgt;
    const where = tgt === 'samsung' ? 'la TV' : 'le PC';
    toast('Lecture lancée sur ' + where + (r.title ? ' : ' + r.title : ''));
    switchTab('player');
  } catch (e) { toast(e.message); }
}

/* --- Built-in Safari HLS playback + progress sync + episode chaining --- */
let lastVlcStreamUrl = '';
let hlsDragSeek = false;
let hlsReqSeq = 0;
let hlsLastProgressSentAt = 0;

function syncHlsProgress(force = false) {
  if (!S.hls || !S.hls.started || S.hls.live) return;
  const p = S.hls.payload;
  if (!p || p.type === 'live') return;
  const now = Date.now();
  if (!force && now - hlsLastProgressSentAt < 15000) return;
  const v = $('hlsVideo');
  const pos = (S.hls.startSecs || 0) + Math.floor(v?.currentTime || 0);
  if (pos < 5) return;
  hlsLastProgressSentAt = now;
  void fetch('/api/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: p.type,
      id: p.id,
      seriesId: p.seriesId,
      title: $('hlsTitle').textContent || '',
      positionSecs: pos,
      durationSecs: S.hls.durationSecs || null
    }),
    keepalive: true
  }).catch(() => {});
}

function stopHlsPlayback(notifyServer = true) {
  syncHlsProgress(true);
  hlsReqSeq++;
  const v = $('hlsVideo');
  if (v) {
    try { v.pause(); } catch {}
    v.removeAttribute('src');
    try { v.load(); } catch {}
  }
  $('hlsPlayOverlay').classList.remove('show');
  const hadStarted = Boolean(S.hls?.started);
  const sid = S.hls?.sessionId || null;
  S.hls = null;
  if (notifyServer && hadStarted) {
    void fetch('/api/hls/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sid ? { sessionId: sid } : {}),
      keepalive: true
    }).catch(() => {});
  }
}

async function watchInSafari(payload, opts = {}) {
  const mySeq = ++hlsReqSeq;
  const keepOpen = opts.keepOpen === true;
  if (!keepOpen) closeSheets(false, true);
  $('hlsTitle').textContent = opts.titleHint || 'Lecture sur ce téléphone';
  $('hlsSeekWrap').style.display = 'none';
  $('hlsAudioWrap').style.display = 'none';
  $('hlsRetryBtn').style.display = 'none';
  $('hlsPlayOverlay').classList.remove('show');
  const nextEp = opts.nextEp || null;
  $('hlsNextEpBtn').style.display = nextEp ? 'flex' : 'none';
  if (nextEp) $('hlsNextEpBtn').textContent = '⏭ Suivant : ' + nextEp.label;

  const v = $('hlsVideo');
  try { v.pause(); } catch {}
  v.removeAttribute('src');
  try { v.load(); } catch {}

  if (!canNativeHls()) {
    S.hls = { payload, nextEp, sessionId: null, started: false, startSecs: 0, durationSecs: null, audioTracks: [], selectedAudio: 0, live: payload.type === 'live', local: false };
    $('hlsBadge').textContent = 'Safari iOS / Mac requis';
    $('hlsBadge').className = 'badge';
    $('hlsStatus').style.display = 'block';
    $('hlsStatus').className = 'hls-note';
    $('hlsStatus').textContent = 'Ce navigateur ne lit pas la vidéo intégrée (Safari iPhone/iPad/Mac requis). Touchez « Ouvrir dans VLC » ci-dessous.';
    openSheet('hlsSheet');
    return;
  }

  $('hlsBadge').textContent = 'Préparation de la vidéo…';
  $('hlsBadge').className = 'badge';
  $('hlsStatus').style.display = 'block';
  $('hlsStatus').className = 'hls-note';
  $('hlsStatus').textContent = 'Préparation en cours (1 à 3 secondes)…';
  S.hls = { payload, nextEp, sessionId: null, started: true, startSecs: opts.startSecs || 0, durationSecs: null, audioTracks: [], selectedAudio: 0, live: payload.type === 'live', local: false };
  openSheet('hlsSheet');

  try {
    const reqBody = { ...payload };
    if (typeof opts.startSecs === 'number' && opts.startSecs > 0) reqBody.startSecs = Math.floor(opts.startSecs);
    if (typeof opts.audioOrder === 'number' && opts.audioOrder >= 0) reqBody.audioOrder = opts.audioOrder;
    const r = await post('/api/hls/start', reqBody, { timeoutMs: 25000 });
    if (mySeq !== hlsReqSeq) {
      if (r.sessionId) {
        void fetch('/api/hls/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: r.sessionId }),
          keepalive: true
        }).catch(() => {});
      }
      return;
    }

    S.hls = {
      payload,
      nextEp,
      sessionId: r.sessionId,
      started: true,
      startSecs: r.startSecs || 0,
      durationSecs: r.durationSecs || null,
      audioTracks: Array.isArray(r.audioTracks) ? r.audioTracks : [],
      selectedAudio: r.selectedAudio || 0,
      live: Boolean(r.live),
      local: Boolean(r.local)
    };
    hlsLastProgressSentAt = 0;
    $('hlsTitle').textContent = r.title || 'Lecture sur ce téléphone';
    $('hlsBadge').textContent = r.local
      ? 'Fichier local • Sans couper la TV'
      : (r.live ? 'Direct via le PC' : 'Streaming via le PC');
    $('hlsBadge').className = 'badge' + (r.local ? ' badge-ok' : '');

    if (!r.live && r.durationSecs > 0) {
      $('hlsSeekWrap').style.display = 'block';
      $('hlsSeekBar').max = String(Math.floor(r.durationSecs));
      $('hlsSeekBar').value = String(r.startSecs || 0);
      $('hlsTimeSummary').textContent = fmtTime(r.startSecs || 0) + ' / ' + fmtTime(r.durationSecs);
    }

    if (S.hls.audioTracks.length > 1) {
      const sel = $('hlsAudioSel');
      sel.innerHTML = '';
      S.hls.audioTracks.forEach((t) => {
        const opt = document.createElement('option');
        opt.value = String(t.audioOrder);
        const parts = [];
        if (t.language) parts.push(t.language.toUpperCase());
        if (t.title) parts.push(t.title);
        if (!parts.length) parts.push('Piste ' + (t.audioOrder + 1));
        opt.textContent = parts.join(' — ');
        if (t.audioOrder === S.hls.selectedAudio) opt.selected = true;
        sel.appendChild(opt);
      });
      $('hlsAudioWrap').style.display = 'flex';
    }

    const validPlaylist = typeof r.playlistUrl === 'string' && (r.playlistUrl.startsWith('http://') || r.playlistUrl.startsWith('https://'));
    if (!validPlaylist) throw new Error('Flux vidéo invalide.');

    $('hlsStatus').style.display = 'none';
    v.src = r.playlistUrl;
    v.play().catch(() => {
      $('hlsPlayOverlay').classList.add('show');
    });
  } catch (e) {
    if (mySeq !== hlsReqSeq) return;
    $('hlsBadge').textContent = 'Indisponible';
    $('hlsStatus').style.display = 'block';
    $('hlsStatus').className = 'hls-note err';
    $('hlsStatus').textContent = e.message || 'Impossible de préparer la lecture sur ce téléphone.';
    $('hlsRetryBtn').style.display = 'flex';
  }
}

async function watchInVlc(payload, opts = {}) {
  try {
    const r = await post('/api/media-link', { ...payload, standalone: isStandalonePwa() });
    const ua = navigator.userAgent || '';
    const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isHttp = (u) => typeof u === 'string' && (u.startsWith('http://') || u.startsWith('https://'));
    const targetUrl = isIos && typeof r.vlcIosUrl === 'string' && r.vlcIosUrl.startsWith('vlc-x-callback://')
      ? r.vlcIosUrl
      : isAndroid && typeof r.vlcAndroidUrl === 'string' && r.vlcAndroidUrl.startsWith('intent://')
        ? r.vlcAndroidUrl
        : isHttp(r.streamUrl)
          ? r.streamUrl
          : '#';
    lastVlcStreamUrl = isHttp(r.streamUrl) ? r.streamUrl : '';
    S.vlcNext = opts.nextEp || null;
    $('vlcNextEpBtn').style.display = S.vlcNext ? 'flex' : 'none';
    if (S.vlcNext) $('vlcNextEpBtn').textContent = '⏭ Suivant dans VLC : ' + S.vlcNext.label;
    $('vlcTitle').textContent = r.title || 'Ouvrir dans VLC';
    const badge = $('vlcBadge');
    badge.textContent = r.local ? 'Fichier local • Sans couper la TV' : 'Streaming via le PC';
    badge.className = 'badge' + (r.local ? ' badge-ok' : '');
    $('vlcOpenLink').href = targetUrl;
    $('vlcUrlTxt').textContent = lastVlcStreamUrl;
    closeSheets(false, true);
    openSheet('vlcSheet');
    if ((isIos || isAndroid) && targetUrl !== '#') {
      toast('Ouverture dans VLC…');
      location.href = targetUrl;
    }
  } catch (e) { toast(e.message); }
}

/* --- Detail sheets with stale-request protection & scroll reset --- */
let detailReqSeq = 0;

function openDetailContainer(title, bodyHtml, footHtml = '') {
  $('detailTitle').textContent = title;
  $('detailBody').innerHTML = bodyHtml;
  $('detailBody').scrollTop = 0;
  const foot = $('detailFoot');
  if (footHtml) {
    foot.innerHTML = footHtml;
    foot.style.display = 'block';
  } else {
    foot.innerHTML = '';
    foot.style.display = 'none';
  }
  openSheet('detailSheet');
}

function buildDetailPlayButtons(opts) {
  const { prefix, resumeSecs, resumeVerb } = opts;
  const playTxt = resumeSecs ? (resumeVerb || 'Reprendre') + ' (' + fmtTime(resumeSecs) + ')' : 'Lire';
  let html = '';
  if (S.target === 'phone') {
    if (S.hlsAvailable) html += '<button type="button" class="btn-primary" id="' + prefix + 'Hls">▶ ' + (resumeSecs ? 'Reprendre sur ce téléphone (' + fmtTime(resumeSecs) + ')' : 'Regarder sur ce téléphone') + '</button>';
    html += '<div class="row-btns"><button type="button" class="btn-sec" id="' + prefix + 'Samsung">📺 Sur la TV</button><button type="button" class="btn-sec" id="' + prefix + 'Pc">🖥 Sur le PC</button></div>';
    html += '<button type="button" class="btn-vlc" id="' + prefix + 'Vlc" style="margin-bottom:8px">Ouvrir dans VLC</button>';
  } else if (S.target === 'samsung') {
    html += '<button type="button" class="btn-primary" id="' + prefix + 'Samsung">▶ ' + playTxt + ' sur la TV</button>';
    html += '<div class="row-btns">' +
      '<button type="button" class="btn-sec" id="' + prefix + 'Pc">🖥 Sur le PC</button>' +
      (S.hlsAvailable ? '<button type="button" class="btn-hls" id="' + prefix + 'Hls">▶ Ce téléphone</button>' : '<button type="button" class="btn-vlc" id="' + prefix + 'Vlc">Ouvrir dans VLC</button>') +
    '</div>';
    if (S.hlsAvailable) html += '<button type="button" class="btn-vlc" id="' + prefix + 'Vlc" style="margin-bottom:8px">Ouvrir dans VLC</button>';
  } else {
    html += '<button type="button" class="btn-primary" id="' + prefix + 'Pc">▶ ' + playTxt + ' sur le PC</button>';
    html += '<div class="row-btns">' +
      '<button type="button" class="btn-sec" id="' + prefix + 'Samsung">📺 Sur la TV</button>' +
      (S.hlsAvailable ? '<button type="button" class="btn-hls" id="' + prefix + 'Hls">▶ Ce téléphone</button>' : '<button type="button" class="btn-vlc" id="' + prefix + 'Vlc">Ouvrir dans VLC</button>') +
    '</div>';
    if (S.hlsAvailable) html += '<button type="button" class="btn-vlc" id="' + prefix + 'Vlc" style="margin-bottom:8px">Ouvrir dans VLC</button>';
  }
  return html;
}

function openResumeEpisodeSheet(item) {
  const payload = { type: 'episode', id: item.id, seriesId: item.seriesId };
  let html = '<div class="detail-head">';
  if (item.image) html += '<img class="detail-poster" src="' + esc(item.image) + '" data-fb-kind="hide" alt="" />';
  html += '<div class="detail-meta"><h3>' + esc(item.title) + '</h3><div class="sub">Reprise à ' + fmtTime(item.positionSecs) + '</div></div></div>';
  html += buildDetailPlayButtons({ prefix: 're', resumeSecs: item.positionSecs, resumeVerb: 'Reprendre' });
  html += '<button type="button" class="btn-sec" id="reOpenSeries" style="width:100%">Voir tous les épisodes de la série</button>';
  openDetailContainer(item.title, html, '<button type="button" class="btn-sec" style="width:100%" data-close-sheet>Fermer</button>');
  $('reSamsung').onclick = () => void withBusy($('reSamsung'), () => triggerPlay(payload, 'samsung'));
  $('rePc').onclick = () => void withBusy($('rePc'), () => triggerPlay(payload, 'pc'));
  if ($('reHls')) $('reHls').onclick = () => void watchInSafari(payload, { titleHint: item.title, startSecs: item.positionSecs || 0 });
  $('reVlc').onclick = () => void withBusy($('reVlc'), () => watchInVlc(payload));
  $('reOpenSeries').onclick = () => void openSeriesDetail(item.seriesId);
}

function openLibraryMovie(libId) {
  const m = S.library?.movies.find((x) => x.libraryId === libId);
  if (!m) return;
  const payload = { type: 'library', id: libId };
  let html = '<div class="detail-head">';
  if (m.image) html += '<img class="detail-poster" src="' + esc(m.image) + '" data-fb-kind="hide" alt="" />';
  html += '<div class="detail-meta"><h3>' + esc(m.title) + '</h3><div class="sub">' + esc(fmtSize(m.sizeBytes)) + '</div><span class="badge badge-ok">Fichier local • Hors-ligne</span></div></div>';
  html += buildDetailPlayButtons({ prefix: 'lib', resumeSecs: m.resumeSecs, resumeVerb: 'Reprendre' });
  if (m.resumeSecs) html += '<button type="button" class="btn-sec" style="width:100%" id="libStartBtn">Depuis le début (' + (S.target === 'samsung' ? 'TV' : 'PC') + ')</button>';
  openDetailContainer(m.title, html, '<button type="button" class="btn-sec" style="width:100%" data-close-sheet>Fermer</button>');
  $('libSamsung').onclick = () => void withBusy($('libSamsung'), () => triggerPlay(payload, 'samsung'));
  $('libPc').onclick = () => void withBusy($('libPc'), () => triggerPlay(payload, 'pc'));
  if ($('libHls')) $('libHls').onclick = () => void watchInSafari(payload, { titleHint: m.title, startSecs: m.resumeSecs || 0 });
  $('libVlc').onclick = () => void withBusy($('libVlc'), () => watchInVlc(payload));
  if ($('libStartBtn')) $('libStartBtn').onclick = () => void withBusy($('libStartBtn'), () => triggerPlay({ ...payload, fromStart: true }, S.target === 'samsung' ? 'samsung' : 'pc'));
}

function openLibrarySeries(idx) {
  const s = S.library?.series[idx];
  if (!s) return;
  const modeCls = S.target === 'phone' ? ' phone' : '';
  const modeLbl = modeTagLabel();
  let html = '<div class="detail-head">';
  if (s.image) html += '<img class="detail-poster" src="' + esc(s.image) + '" data-fb-kind="hide" alt="" />';
  html += '<div class="detail-meta"><h3>' + esc(s.title) + '</h3><div class="sub">' + s.episodes.length + ' épisode(s) • ' + esc(fmtSize(s.totalSizeBytes)) + '</div><span class="badge badge-ok">Hors-ligne</span></div></div>';
  html += '<div class="ep-list">' + s.episodes.map((ep, i) => {
    const tag = ep.resumeSecs ? '<span class="mode-tag">' + fmtTime(ep.resumeSecs) + '</span>' : ep.watched ? '<span class="mode-tag ok">✓ Vu</span>' : '';
    return '<div class="row-wrap in-sheet"><div class="row-head">' +
      '<button type="button" class="ep-row" data-lib-ep-idx="' + i + '">' +
        '<span class="ep-title">' + esc(ep.title) + '</span>' +
        '<span class="ep-meta-tags">' + tag + '<span class="mode-tag' + modeCls + '" data-auto-mode="1">' + modeLbl + '</span></span>' +
      '</button>' +
      '<button type="button" class="more-btn" data-toggle-drawer aria-label="Plus d’options">⋯</button>' +
      '</div><div class="row-drawer">' +
        '<button type="button" class="act-mini tv" data-lib-ep-samsung="' + i + '">📺 TV</button>' +
        '<button type="button" class="act-mini" data-lib-ep-pc="' + i + '">🖥 PC</button>' +
        (S.hlsAvailable ? '<button type="button" class="act-mini phone" data-lib-ep-hls="' + i + '">▶ Téléphone</button>' : '') +
        '<button type="button" class="act-mini vlc" data-lib-ep-vlc="' + i + '">VLC</button>' +
      '</div></div>';
  }).join('') + '</div>';
  openDetailContainer(s.title, html, '<button type="button" class="btn-sec" style="width:100%" data-close-sheet>Fermer</button>');

  const buildNext = (i) => {
    const nxt = s.episodes[i + 1];
    if (!nxt) return null;
    return { payload: { type: 'library', id: nxt.libraryId }, label: nxt.title, startSecs: nxt.resumeSecs || 0, nextEp: buildNext(i + 1) };
  };
  const body = $('detailBody');
  bindBrowseHandlers(body);
  body.querySelectorAll('[data-lib-ep-idx]').forEach((b) => {
    const i = Number(b.dataset.libEpIdx);
    const ep = s.episodes[i];
    b.onclick = () => void playByTarget({ type: 'library', id: ep.libraryId }, { titleHint: ep.title, startSecs: ep.resumeSecs || 0, nextEp: buildNext(i), btn: b });
  });
  body.querySelectorAll('[data-lib-ep-samsung]').forEach((b) => {
    const ep = s.episodes[Number(b.dataset.libEpSamsung)];
    b.onclick = () => void withBusy(b, () => triggerPlay({ type: 'library', id: ep.libraryId }, 'samsung'));
  });
  body.querySelectorAll('[data-lib-ep-pc]').forEach((b) => {
    const ep = s.episodes[Number(b.dataset.libEpPc)];
    b.onclick = () => void withBusy(b, () => triggerPlay({ type: 'library', id: ep.libraryId }, 'pc'));
  });
  body.querySelectorAll('[data-lib-ep-hls]').forEach((b) => {
    const i = Number(b.dataset.libEpHls);
    const ep = s.episodes[i];
    b.onclick = () => void watchInSafari({ type: 'library', id: ep.libraryId }, { titleHint: ep.title, startSecs: ep.resumeSecs || 0, nextEp: buildNext(i) });
  });
  body.querySelectorAll('[data-lib-ep-vlc]').forEach((b) => {
    const i = Number(b.dataset.libEpVlc);
    const ep = s.episodes[i];
    b.onclick = () => void withBusy(b, () => watchInVlc({ type: 'library', id: ep.libraryId }, { nextEp: buildNext(i) }));
  });
}

async function openMovieDetail(id) {
  const mySeq = ++detailReqSeq;
  openDetailContainer('Chargement…', '<div class="empty">Chargement de la fiche…</div>');
  try {
    const m = await req('/api/movie?id=' + id);
    if (mySeq !== detailReqSeq) return;
    const payload = { type: 'movie', id };
    const scoreTxt = m.tmdbRating
      ? '★ ' + m.tmdbRating + ' TMDB' + (m.tmdbVoteCount ? ' (' + m.tmdbVoteCount + ')' : '')
      : m.rating ? '★ ' + m.rating : null;
    let html = '<div class="detail-head">';
    if (m.image) html += '<img class="detail-poster" src="' + esc(m.image) + '" data-fb-kind="hide" alt="" />';
    html += '<div class="detail-meta"><h3>' + esc(m.title) + '</h3><div class="sub">' + [m.year, fmtDur(m.durationSecs), m.genre].filter(Boolean).map(esc).join(' • ') + '</div>';
    html += '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">';
    html += m.local ? '<span class="badge badge-ok">Téléchargé • Hors-ligne</span>' : '<span class="badge">Catalogue IPTV</span>';
    if (scoreTxt) html += '<span class="badge badge-gold">' + esc(scoreTxt) + '</span>';
    if (m.imdbId) html += '<a class="imdb-link" href="https://www.imdb.com/title/' + encodeURIComponent(m.imdbId) + '/" target="_blank" rel="noopener noreferrer">IMDb ↗</a>';
    html += '</div></div></div>';

    html += buildDetailPlayButtons({ prefix: 'm', resumeSecs: m.resumeSecs, resumeVerb: 'Reprendre' });
    if (m.resumeSecs) html += '<button type="button" class="btn-sec" style="width:100%;margin-bottom:8px" id="mStart">Depuis le début (' + (S.target === 'samsung' ? 'TV' : 'PC') + ')</button>';
    html += '<div class="row-btns"><button type="button" class="btn-sec" id="mFav"' + (m.local ? ' style="grid-column:1/-1"' : '') + '>' + (m.favorite ? '★ Retirer favori' : '☆ Favori') + '</button>' +
      (m.local ? '' : '<button type="button" class="btn-sec" id="mDl">⬇ Télécharger (PC)</button>') + '</div>';
    if (m.plot) html += '<p class="meta-line">' + esc(m.plot) + '</p>';
    if (m.director) html += '<p class="meta-line"><strong>Réalisation :</strong> ' + esc(m.director) + '</p>';
    if (m.cast) html += '<p class="meta-line"><strong>Casting :</strong> ' + esc(m.cast) + '</p>';

    openDetailContainer(m.title, html, '<button type="button" class="btn-sec" style="width:100%" data-close-sheet>Fermer</button>');
    $('mSamsung').onclick = () => void withBusy($('mSamsung'), () => triggerPlay(payload, 'samsung'));
    $('mPc').onclick = () => void withBusy($('mPc'), () => triggerPlay(payload, 'pc'));
    if ($('mHls')) $('mHls').onclick = () => void watchInSafari(payload, { titleHint: m.title, startSecs: m.resumeSecs || 0 });
    $('mVlc').onclick = () => void withBusy($('mVlc'), () => watchInVlc(payload));
    if ($('mStart')) $('mStart').onclick = () => void withBusy($('mStart'), () => triggerPlay({ ...payload, fromStart: true }, S.target === 'samsung' ? 'samsung' : 'pc'));
    $('mFav').onclick = () => void withBusy($('mFav'), async () => {
      try {
        const r = await post('/api/favorite', { kind: 'movie', id, favorite: !m.favorite });
        m.favorite = r.favorite;
        $('mFav').textContent = m.favorite ? '★ Retirer favori' : '☆ Favori';
        toast(m.favorite ? 'Ajouté aux favoris' : 'Retiré des favoris');
        if (S.section === 'favorites') void loadSection(true);
      } catch (e) { toast(e.message); }
    });
    if ($('mDl')) $('mDl').onclick = () => void withBusy($('mDl'), async () => {
      try {
        await post('/api/download', { kind: 'movie', id });
        $('mDl').textContent = '✓ En file';
        $('mDl').dataset.done = '1';
        toast('Téléchargement ajouté à la file');
      } catch (e) { toast(e.message); }
    }).then(() => { if ($('mDl')?.dataset.done === '1') $('mDl').disabled = true; });
  } catch (e) {
    if (mySeq === detailReqSeq) openDetailContainer('Erreur', '<div class="empty">' + esc(e.message) + '</div>');
  }
}

async function openSeriesDetail(id) {
  const mySeq = ++detailReqSeq;
  openDetailContainer('Chargement…', '<div class="empty">Chargement des saisons…</div>');
  try {
    const s = await req('/api/series?id=' + id);
    if (mySeq !== detailReqSeq) return;
    // Smart default season: pick the season with the latest in-progress or next unwatched episode
    let selSeason = s.seasons[0]?.seasonNumber ?? 1;
    const inProgSeason = s.seasons.find((sn) => sn.episodes.some((ep) => ep.resumeSecs > 0));
    if (inProgSeason) selSeason = inProgSeason.seasonNumber;
    else {
      const partiallyWatched = s.seasons.find((sn) => sn.episodes.some((ep) => ep.watched) && sn.episodes.some((ep) => !ep.watched));
      if (partiallyWatched) selSeason = partiallyWatched.seasonNumber;
    }

    const queuedEps = new Set();
    const draw = (preserveScroll = false) => {
      const prevScroll = preserveScroll ? $('detailBody').scrollTop : 0;
      const season = s.seasons.find((x) => x.seasonNumber === selSeason) || s.seasons[0];
      const modeCls = S.target === 'phone' ? ' phone' : '';
      const modeLbl = modeTagLabel();
      let html = '<div class="detail-head">';
      if (s.image) html += '<img class="detail-poster" src="' + esc(s.image) + '" data-fb-kind="hide" alt="" />';
      html += '<div class="detail-meta"><h3>' + esc(s.title) + '</h3><div class="sub">' + [s.year, s.genre, s.rating ? '★ ' + s.rating : null].filter(Boolean).map(esc).join(' • ') + '</div>';
      html += '<button type="button" class="btn-sec" id="sFav" style="padding:8px 12px;font-size:13px">' + (s.favorite ? '★ Favori' : '☆ Ajouter aux favoris') + '</button></div></div>';
      if (s.plot) html += '<p class="meta-line" style="margin:0 0 10px">' + esc(s.plot) + '</p>';
      if (s.seasons.length > 1) {
        html += '<select class="cat-select" id="seasonSel" aria-label="Saison" style="margin-bottom:8px">' + s.seasons.map((sn) => '<option value="' + sn.seasonNumber + '" ' + (sn.seasonNumber === selSeason ? 'selected' : '') + '>Saison ' + sn.seasonNumber + ' (' + sn.episodes.length + ' ép.)</option>').join('') + '</select>';
      }
      if (season) {
        const remaining = season.episodes.filter((ep) => !ep.local && !queuedEps.has(ep.id)).length;
        html += '<button type="button" class="btn-sec" id="dlSeasonBtn" style="width:100%;margin-bottom:10px"' + (remaining === 0 ? ' disabled' : '') + '>' +
          (remaining === 0 ? '✓ Saison ' + season.seasonNumber + ' téléchargée ou en file' : '⬇ Télécharger la saison ' + season.seasonNumber + ' (' + remaining + ' ép.)') +
          '</button>';
        html += '<div class="ep-list">' + season.episodes.map((ep, i) => {
          const isDone = ep.local || queuedEps.has(ep.id);
          const epCode = 'E' + String(ep.episodeNum).padStart(2, '0');
          const statusTag = ep.resumeSecs
            ? '<span class="mode-tag">' + fmtTime(ep.resumeSecs) + '</span>'
            : ep.watched
              ? '<span class="mode-tag ok">✓</span>'
              : ep.local
                ? '<span class="mode-tag ok">Local</span>'
                : '';
          return '<div class="row-wrap in-sheet"><div class="row-head">' +
            '<button type="button" class="ep-row" data-ep-idx="' + i + '">' +
              '<span class="ep-title"><strong>' + epCode + '</strong> — ' + esc(ep.title) + '</span>' +
              '<span class="ep-meta-tags">' + statusTag + '<span class="mode-tag' + modeCls + '" data-auto-mode="1">' + modeLbl + '</span></span>' +
            '</button>' +
            '<button type="button" class="more-btn" data-toggle-drawer aria-label="Plus d’options">⋯</button>' +
            '</div><div class="row-drawer">' +
              '<button type="button" class="act-mini tv" data-ep-samsung="' + i + '">📺 TV</button>' +
              '<button type="button" class="act-mini" data-ep-pc="' + i + '">🖥 PC</button>' +
              (S.hlsAvailable ? '<button type="button" class="act-mini phone" data-ep-hls="' + i + '">▶ Téléphone</button>' : '') +
              '<button type="button" class="act-mini vlc" data-ep-vlc="' + i + '">VLC</button>' +
              '<button type="button" class="act-mini ' + (isDone ? 'done' : '') + '" data-ep-dl="' + ep.id + '"' + (isDone ? ' disabled' : '') + '>' + (ep.local ? '✓ Local' : queuedEps.has(ep.id) ? '✓ En file' : '⬇ PC') + '</button>' +
            '</div></div>';
        }).join('') + '</div>';
      }
      openDetailContainer(s.title, html, '<button type="button" class="btn-sec" style="width:100%" data-close-sheet>Fermer</button>');
      if (preserveScroll) $('detailBody').scrollTop = prevScroll;

      const body = $('detailBody');
      bindBrowseHandlers(body);
      const epFullTitle = (ep) => s.title + ' S' + String(ep.season).padStart(2, '0') + 'E' + String(ep.episodeNum).padStart(2, '0');
      const buildNext = (i) => {
        if (!season) return null;
        const nxt = season.episodes[i + 1];
        if (!nxt) return null;
        return {
          payload: { type: 'episode', id: nxt.episodeId ?? nxt.id, seriesId: id },
          label: 'E' + String(nxt.episodeNum).padStart(2, '0'),
          titleHint: epFullTitle(nxt),
          startSecs: nxt.resumeSecs || 0,
          nextEp: buildNext(i + 1)
        };
      };

      $('sFav').onclick = () => void withBusy($('sFav'), async () => {
        try {
          const r = await post('/api/favorite', { kind: 'series', id, favorite: !s.favorite });
          s.favorite = r.favorite;
          $('sFav').textContent = s.favorite ? '★ Favori' : '☆ Ajouter aux favoris';
          toast(s.favorite ? 'Ajouté aux favoris' : 'Retiré des favoris');
          if (S.section === 'favorites') void loadSection(true);
        } catch (e) { toast(e.message); }
      });
      if ($('seasonSel')) $('seasonSel').onchange = (e) => { selSeason = Number(e.target.value); draw(false); };
      if ($('dlSeasonBtn') && season) $('dlSeasonBtn').onclick = () => void withBusy($('dlSeasonBtn'), async () => {
        try {
          const r = await post('/api/download', { kind: 'season', seriesId: id, seasonNumber: season.seasonNumber });
          season.episodes.forEach((ep) => { if (!ep.local) queuedEps.add(ep.id); });
          toast(r.added > 0 ? r.added + ' épisode(s) ajouté(s) à la file' : 'Déjà téléchargé');
          draw(true);
        } catch (e) { toast(e.message); }
      });

      if (season) {
        body.querySelectorAll('[data-ep-idx]').forEach((b) => {
          const i = Number(b.dataset.epIdx);
          const ep = season.episodes[i];
          b.onclick = () => void playByTarget(
            { type: 'episode', id: ep.id, seriesId: id },
            { titleHint: epFullTitle(ep), startSecs: ep.resumeSecs || 0, nextEp: buildNext(i), btn: b }
          );
        });
        body.querySelectorAll('[data-ep-samsung]').forEach((b) => {
          const ep = season.episodes[Number(b.dataset.epSamsung)];
          b.onclick = () => void withBusy(b, () => triggerPlay({ type: 'episode', id: ep.id, seriesId: id }, 'samsung'));
        });
        body.querySelectorAll('[data-ep-pc]').forEach((b) => {
          const ep = season.episodes[Number(b.dataset.epPc)];
          b.onclick = () => void withBusy(b, () => triggerPlay({ type: 'episode', id: ep.id, seriesId: id }, 'pc'));
        });
        body.querySelectorAll('[data-ep-hls]').forEach((b) => {
          const i = Number(b.dataset.epHls);
          const ep = season.episodes[i];
          b.onclick = () => void watchInSafari(
            { type: 'episode', id: ep.id, seriesId: id },
            { titleHint: epFullTitle(ep), startSecs: ep.resumeSecs || 0, nextEp: buildNext(i) }
          );
        });
        body.querySelectorAll('[data-ep-vlc]').forEach((b) => {
          const i = Number(b.dataset.epVlc);
          const ep = season.episodes[i];
          b.onclick = () => void withBusy(b, () => watchInVlc({ type: 'episode', id: ep.id, seriesId: id }, { nextEp: buildNext(i) }));
        });
        // Update episode download button in place without resetting scroll
        body.querySelectorAll('[data-ep-dl]').forEach((b) => {
          b.onclick = async () => {
            const epId = Number(b.dataset.epDl);
            b.disabled = true;
            try {
              await post('/api/download', { kind: 'series', id: epId, seriesId: id });
              queuedEps.add(epId);
              b.classList.add('done');
              b.textContent = '✓ En file';
              toast('Épisode ajouté à la file');
              const rem = season.episodes.filter((ep) => !ep.local && !queuedEps.has(ep.id)).length;
              const sb = $('dlSeasonBtn');
              if (sb) {
                sb.disabled = rem === 0;
                sb.textContent = rem === 0
                  ? '✓ Saison ' + season.seasonNumber + ' téléchargée ou en file'
                  : '⬇ Télécharger la saison ' + season.seasonNumber + ' (' + rem + ' ép.)';
              }
            } catch (e) { toast(e.message); b.disabled = false; }
          };
        });
      }
    };
    draw(false);
  } catch (e) {
    if (mySeq === detailReqSeq) openDetailContainer('Erreur', '<div class="empty">' + esc(e.message) + '</div>');
  }
}

/* --- D-Pad with pointer capture & safe timer cleanup --- */
const activeRepeatStoppers = new Set();
function stopAllDpadRepeat() {
  activeRepeatStoppers.forEach((fn) => fn());
  activeRepeatStoppers.clear();
}
function sendNav(action) {
  if (navigator.vibrate) navigator.vibrate(12);
  void post('/api/nav', { action, target: getRemoteNavScreen() }).catch((e) => toast(e.message));
}
function bindRepeat(btn, action) {
  let holdTimer = null, repTimer = null;
  const stop = () => {
    clearTimeout(holdTimer);
    clearInterval(repTimer);
    holdTimer = null;
    repTimer = null;
    activeRepeatStoppers.delete(stop);
  };
  btn.onpointerdown = (e) => {
    e.preventDefault();
    try { btn.setPointerCapture(e.pointerId); } catch {}
    sendNav(action);
    if (['up','down','left','right'].includes(action)) {
      activeRepeatStoppers.add(stop);
      holdTimer = setTimeout(() => { repTimer = setInterval(() => sendNav(action), 130); }, 360);
    }
  };
  btn.onpointerup = stop;
  btn.onpointercancel = stop;
  btn.onlostpointercapture = stop;
}
$('tabRemote').querySelectorAll('[data-nav]').forEach((b) => bindRepeat(b, b.dataset.nav));
function setPilot(next) {
  S.remoteTarget = next === 'samsung' ? 'samsung' : 'pc';
  updateTargetUi();
  toast(S.remoteTarget === 'samsung' ? 'Pilote : TV' : 'Pilote : PC');
}
$('pilotBtn').onclick = () => setPilot(getRemoteNavScreen() === 'samsung' ? 'pc' : 'samsung');
document.querySelectorAll('[data-pilot]').forEach((b) => {
  b.onclick = () => { if (getRemoteNavScreen() !== b.dataset.pilot) setPilot(b.dataset.pilot); };
});
$('toggleTvKbd').onclick = () => {
  const form = $('tvSearchForm');
  const open = form.classList.toggle('open');
  $('toggleTvKbd').classList.toggle('active', open);
  if (open) $('tvQ').focus();
  else $('tvQ').blur();
};
$('tvSearchForm').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('tvQ').value.trim();
  if (!q) return;
  try {
    const tgt = getRemoteNavScreen();
    await post('/api/tv-search', { query: q, target: tgt });
    $('tvQ').value = '';
    $('tvQ').blur();
    $('tvSearchForm').classList.remove('open');
    $('toggleTvKbd').classList.remove('active');
    toast(tgt === 'samsung' ? 'Recherche envoyée à la TV' : 'Recherche envoyée au PC');
  } catch (err) { toast(err.message); }
};
$('vDown').onclick = () => void post('/api/player', { action: 'volumeDelta', value: -5, target: 'pc' }).catch((e) => toast(e.message));
$('vUp').onclick = () => void post('/api/player', { action: 'volumeDelta', value: 5, target: 'pc' }).catch((e) => toast(e.message));
$('vMute').onclick = () => void post('/api/player', { action: 'mute', target: 'pc' }).catch((e) => toast(e.message));

/* --- TV Samsung & PC Player tab (anti-SSE slider bounce + throttled volume + 2-tap Stop) --- */
let dragSeek = false, dragVol = false;
let seekLockUntil = 0, volLockUntil = 0, lastVolSentAt = 0;
let stopConfirmTimer = null, stopArmed = false;

function renderPlayer() {
  const root = $('tabPlayer');
  const screen = getActivePlayerScreen();
  if (!screen) {
    dragSeek = false;
    dragVol = false;
    stopArmed = false;
    clearTimeout(stopConfirmTimer);
    if (!$('playerEmptyRoot')) {
      root.innerHTML = '<div class="empty" id="playerEmptyRoot"><span class="empty-title">Aucune lecture en cours</span>Choisissez un film, une série, une chaîne ou un programme du Guide TV dans l’onglet Accueil.<br/><br/><button type="button" class="btn-primary" style="max-width:240px;margin:0 auto" id="goBrowse">Ouvrir le catalogue</button></div>';
      $('goBrowse').onclick = () => switchTab('browse');
    }
    return;
  }

  const isSamsung = screen === 'samsung';
  const bothActive = isSamsungPlayerActive() && isPcPlayerActive();
  const p = isSamsung ? S.tizen.player : S.player;
  const hasDur = isSamsung
    ? (!p.live && typeof p.durationSecs === 'number' && p.durationSecs > 0)
    : (typeof p.durationSecs === 'number' && p.durationSecs > 0);
  const layoutKey = screen + ':' + (hasDur ? '1' : '0') + ':' + (bothActive ? '2' : '1');
  const existing = $('playerActiveRoot');

  if (!existing || existing.dataset.layoutKey !== layoutKey) {
    dragSeek = false;
    dragVol = false;
    stopArmed = false;
    clearTimeout(stopConfirmTimer);
    root.innerHTML = '<div class="player-wrap" id="playerActiveRoot" data-layout-key="' + layoutKey + '">' +
      (bothActive
        ? '<div class="player-switch">' +
            '<button type="button" id="swSamsung" class="' + (isSamsung ? 'active' : '') + '">TV</button>' +
            '<button type="button" id="swPc" class="' + (!isSamsung ? 'active' : '') + '">PC</button>' +
          '</div>'
        : '') +
      '<span class="badge" id="pBadge"></span>' +
      '<div class="player-title" id="pTitle"></div>' +
      '<div class="player-meta" id="pMeta"></div>' +
      (hasDur ? '<div class="seek-wrap"><input type="range" class="range" id="seekBar" min="0" max="1" value="0" aria-label="Progression" /><div class="time-row"><span id="pPos">00:00</span><span id="pDur">00:00</span></div></div>' : '') +
      '<div class="transport">' +
        '<button type="button" class="tr-sec" id="trPrev">' + (hasDur ? '−10s' : (isSamsung ? '−30s' : '◀ Préc.')) + '</button>' +
        '<button type="button" class="tr-main" id="trToggle" aria-label="Lecture / Pause">▶</button>' +
        '<button type="button" class="tr-sec" id="trNext">' + (hasDur ? '+30s' : (isSamsung ? '+30s' : 'Suiv. ▶')) + '</button>' +
      '</div>' +
      (isSamsung
        ? '<div style="font-size:12px;color:var(--muted);text-align:center">Volume : télécommande TV ou barre de son</div>'
        : '<div class="vol-row"><button type="button" class="icon-btn" id="pMuteBtn" aria-label="Muet">🔊</button><input type="range" class="range" id="volBar" min="0" max="100" value="100" aria-label="Volume" /><span id="pVolPct" style="width:40px;text-align:right;font-size:13px">100%</span></div>') +
      '<div class="player-actions">' +
        '<button type="button" class="act-chip" id="pAudio">🎵 Audio</button>' +
        '<button type="button" class="act-chip" id="pSub">💬 Sous-titres</button>' +
        (!isSamsung && hasDur ? '<button type="button" class="act-chip" id="pPrevCh">⏮ Précédent</button><button type="button" class="act-chip" id="pNextCh">⏭ Suivant</button>' : '') +
        (!isSamsung ? '<button type="button" class="act-chip" id="pFs">⛶ Plein écran</button>' : '') +
        '<button type="button" class="act-chip stop" id="pStop">⏹ Arrêter</button>' +
      '</div></div>';

    if ($('swSamsung')) $('swSamsung').onclick = () => { S.playerView = 'samsung'; renderPlayer(); renderMini(); };
    if ($('swPc')) $('swPc').onclick = () => { S.playerView = 'pc'; renderPlayer(); renderMini(); };

    const act = (action, value, msg) => post('/api/player', { action, value, target: screen }).then((r) => {
      if (r.player) S.player = r.player;
      if (r.tizen) S.tizen = r.tizen;
      renderPlayer();
      renderMini();
      if (msg) toast(msg);
    }).catch((e) => toast(e.message));

    const sb = $('seekBar');
    if (sb) {
      const startSeek = () => { dragSeek = true; };
      const endSeek = () => { dragSeek = false; seekLockUntil = Date.now() + 1200; };
      sb.addEventListener('pointerdown', startSeek);
      sb.addEventListener('touchstart', startSeek, { passive: true });
      sb.addEventListener('pointerup', endSeek);
      sb.addEventListener('pointercancel', endSeek);
      sb.addEventListener('touchend', endSeek);
      sb.addEventListener('touchcancel', endSeek);
      sb.oninput = (e) => { if ($('pPos')) $('pPos').textContent = fmtTime(Number(e.target.value)); };
      sb.onchange = (e) => { dragSeek = false; seekLockUntil = Date.now() + 1400; void act('seek', Number(e.target.value)); };
    }
    const vb = $('volBar');
    if (vb) {
      const startVol = () => { dragVol = true; };
      const endVol = () => { dragVol = false; volLockUntil = Date.now() + 800; };
      vb.addEventListener('pointerdown', startVol);
      vb.addEventListener('touchstart', startVol, { passive: true });
      vb.addEventListener('pointerup', endVol);
      vb.addEventListener('pointercancel', endVol);
      vb.addEventListener('touchend', endVol);
      vb.addEventListener('touchcancel', endVol);
      vb.oninput = (e) => {
        const v = Math.round(Number(e.target.value));
        if ($('pVolPct')) $('pVolPct').textContent = v + '%';
        const now = Date.now();
        if (now - lastVolSentAt >= 150) {
          lastVolSentAt = now;
          volLockUntil = now + 800;
          void post('/api/player', { action: 'volume', value: v, target: 'pc' }).catch(() => {});
        }
      };
      vb.onchange = (e) => { dragVol = false; volLockUntil = Date.now() + 1000; void act('volume', Number(e.target.value)); };
    }

    if ($('pMuteBtn')) $('pMuteBtn').onclick = () => void act('mute');
    $('trToggle').onclick = () => void act('toggle');
    $('trPrev').onclick = () => void (hasDur ? act('seekDelta', -10) : (isSamsung ? act('seekDelta', -30) : act('previous')));
    $('trNext').onclick = () => void (hasDur ? act('seekDelta', 30) : (isSamsung ? act('seekDelta', 30) : act('next')));
    $('pAudio').onclick = () => void act('cycleAudio', undefined, 'Piste audio changée');
    $('pSub').onclick = () => void act('cycleSubtitle', undefined, 'Sous-titres changés');
    if ($('pPrevCh')) $('pPrevCh').onclick = () => void act('previous');
    if ($('pNextCh')) $('pNextCh').onclick = () => void act('next');
    if ($('pFs')) $('pFs').onclick = () => void act('fullscreen');
    $('pStop').onclick = () => {
      const btn = $('pStop');
      if (!stopArmed) {
        stopArmed = true;
        btn.classList.add('armed');
        btn.textContent = 'Confirmer l’arrêt ?';
        clearTimeout(stopConfirmTimer);
        stopConfirmTimer = setTimeout(() => {
          stopArmed = false;
          if ($('pStop')) { $('pStop').classList.remove('armed'); $('pStop').textContent = '⏹ Arrêter'; }
        }, 2500);
        return;
      }
      stopArmed = false;
      clearTimeout(stopConfirmTimer);
      void act('stop');
    };
  }

  $('pBadge').textContent = isSamsung
    ? (hasDur ? 'En lecture sur la TV' : 'En direct sur la TV')
    : (hasDur ? 'En lecture sur le PC' : 'En direct sur le PC');
  $('pBadge').className = 'badge' + (hasDur ? '' : ' badge-live');
  $('pTitle').textContent = p.title || 'Lecture en cours';
  const metaParts = isSamsung
    ? [p.local ? 'Fichier local (4K)' : 'Streaming', p.audioTrack, p.subtitleTrack ? ('ST: ' + p.subtitleTrack) : null]
    : [p.source === 'local' ? 'Fichier local' : 'Streaming', p.audioTrack];
  $('pMeta').textContent = metaParts.filter(Boolean).join(' • ');
  $('trToggle').textContent = p.state === 'playing' ? '⏸' : '▶';
  if ($('pMuteBtn')) $('pMuteBtn').textContent = p.muted ? '🔇' : '🔊';
  if ($('pFs')) $('pFs').classList.toggle('active', Boolean(p.fullscreen));
  const now = Date.now();
  if (hasDur && $('seekBar')) {
    const dur = Math.floor(p.durationSecs);
    const pos = Math.floor(p.positionSecs || 0);
    $('seekBar').max = String(dur);
    $('pDur').textContent = fmtTime(dur);
    if (!dragSeek && now >= seekLockUntil) {
      $('seekBar').value = String(pos);
      $('pPos').textContent = fmtTime(pos);
    }
  }
  if (!isSamsung && !dragVol && now >= volLockUntil && $('volBar')) {
    const vol = Math.round(p.volume ?? 100);
    $('volBar').value = String(vol);
    $('pVolPct').textContent = vol + '%';
  }
}

function renderMini() {
  const mp = $('mini');
  const screen = getActivePlayerScreen();
  if (!screen || S.tab === 'player') { mp.classList.add('hidden'); return; }
  const isSamsung = screen === 'samsung';
  const p = isSamsung ? S.tizen.player : S.player;
  const label = isSamsung ? 'TV' : 'PC';
  mp.classList.remove('hidden');
  $('miniTitle').textContent = p.title || ('Lecture sur ' + label);
  const hasDur = isSamsung ? (!p.live && p.durationSecs > 0) : Boolean(p.durationSecs);
  $('miniSub').textContent = hasDur
    ? ((p.state === 'playing' ? label + ' • ' : label + ' en pause • ') + fmtTime(p.positionSecs))
    : ('En direct • ' + label);
  $('miniToggle').textContent = p.state === 'playing' ? '⏸' : '▶';
}

/* --- Persistent 3-panel tab switching (preserves Browse scroll!) --- */
function currentNavTab() {
  if (S.tab !== 'browse') return 'remote';
  if (S.searchMode || S.search.trim() || S.section === 'guide') return 'search';
  if (S.section === 'live') return 'live';
  return 'home';
}
function updateNavTabs() {
  const cur = currentNavTab();
  document.querySelectorAll('.tab[data-goto]').forEach((t) => {
    const on = t.dataset.goto === cur;
    t.classList.toggle('active', on);
    if (on) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });
}
function clickSectionPill(sec) {
  const pill = $('sectionPills').querySelector('[data-sec="' + sec + '"]');
  if (pill) pill.click();
}
function goNav(dest) {
  if (dest === 'remote') { switchTab('remote'); return; }
  const wasBrowse = S.tab === 'browse';
  if (dest === 'search') {
    S.searchMode = true;
    switchTab('browse');
    $('tabBrowse').scrollTop = 0;
    $('searchInput').focus();
    updateNavTabs();
    return;
  }
  S.searchMode = false;
  switchTab('browse');
  if (dest === 'live') {
    if (S.section !== 'live' || S.search.trim()) clickSectionPill('live');
    else if (wasBrowse) $('tabBrowse').scrollTop = 0;
  } else if (S.search.trim() || S.section === 'live' || S.section === 'guide') {
    clickSectionPill('library');
  } else if (wasBrowse) {
    $('tabBrowse').scrollTop = 0;
  }
  updateNavTabs();
}

function switchTab(next) {
  stopAllDpadRepeat();
  S.tab = next;
  updateNavTabs();
  $('tabBrowse').classList.toggle('active', S.tab === 'browse');
  $('tabRemote').classList.toggle('active', S.tab === 'remote');
  $('tabPlayer').classList.toggle('active', S.tab === 'player');
  if (S.tab === 'remote') $('tabRemote').scrollTop = 0;
  if (S.tab === 'player') { $('tabPlayer').scrollTop = 0; renderPlayer(); }
  renderMini();
}

/* --- Bottom sheet open/close + swipe-down + History API back-swipe --- */
const SHEET_IDS = ['detailSheet', 'hlsSheet', 'vlcSheet', 'refreshSheet', 'powerSheet'];
let pushedSheetState = false;

function hasOpenSheet() {
  return SHEET_IDS.some((id) => $(id).classList.contains('open'));
}
function openSheet(id) {
  if (!hasOpenSheet() && !pushedSheetState) {
    try { history.pushState({ tvSheet: true }, ''); pushedSheetState = true; } catch {}
  }
  $(id).classList.add('open');
  document.body.classList.add('sheet-open');
}
let ignoreNextPopstate = 0;
function closeSheets(fromPopstate = false, keepHistory = false) {
  const wasOpen = hasOpenSheet();
  const hlsWasOpen = $('hlsSheet').classList.contains('open');
  SHEET_IDS.forEach((id) => $(id).classList.remove('open'));
  document.body.classList.remove('sheet-open');
  if (hlsWasOpen) stopHlsPlayback(true);
  S.pendingPower = null;
  $('pwrConfirm').style.display = 'none';
  if (wasOpen && pushedSheetState && !fromPopstate && !keepHistory) {
    pushedSheetState = false;
    ignoreNextPopstate++;
    try { history.back(); } catch { ignoreNextPopstate = Math.max(0, ignoreNextPopstate - 1); }
  } else if (fromPopstate) {
    pushedSheetState = false;
  }
}
window.addEventListener('popstate', () => {
  if (ignoreNextPopstate > 0) { ignoreNextPopstate--; return; }
  if (hasOpenSheet()) closeSheets(true);
});
// Delegated image error fallback (CSP-safe: zero inline onerror handlers)
document.addEventListener('error', (e) => {
  const el = e.target;
  if (!el || el.tagName !== 'IMG') return;
  const kind = el.getAttribute('data-fb-kind');
  if (kind === 'poster') _fbPoster(el);
  else if (kind === 'logo') _fbLogo(el);
  else if (kind === 'hide') _hideImg(el);
}, true);

// Close on backdrop only when both pointerdown & pointerup target the backdrop (no drag-out close)
SHEET_IDS.forEach((id) => {
  const bd = $(id);
  let downOnBackdrop = false;
  bd.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === bd; });
  bd.addEventListener('pointerup', (e) => {
    if (downOnBackdrop && e.target === bd) closeSheets();
    downOnBackdrop = false;
  });
});

// Swipe-down to dismiss on every sheet header
document.querySelectorAll('[data-swipe-close]').forEach((head) => {
  const sheet = head.closest('.sheet');
  let startY = 0, dy = 0, tracking = false;
  head.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    startY = e.touches[0].clientY;
    dy = 0;
    tracking = true;
    sheet.style.transition = 'none';
  }, { passive: true });
  head.addEventListener('touchmove', (e) => {
    if (!tracking) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    sheet.style.transform = 'translateY(' + dy + 'px)';
  }, { passive: true });
  const endSwipe = () => {
    if (!tracking) return;
    tracking = false;
    sheet.style.transition = '';
    sheet.style.transform = '';
    if (dy > 65) closeSheets();
  };
  head.addEventListener('touchend', endSwipe);
  head.addEventListener('touchcancel', endSwipe);
});

document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('[data-close-sheet]')) closeSheets();
});

/* --- Search wiring (persistent input: iOS keyboard NEVER drops) --- */
let searchReqSeq = 0;
let searchAbort = null;

async function runSearch(query) {
  const mySeq = ++searchReqSeq;
  if (searchAbort) searchAbort.abort();
  searchAbort = new AbortController();
  try {
    const res = await req('/api/search?q=' + encodeURIComponent(query), { signal: searchAbort.signal });
    if (mySeq !== searchReqSeq || S.search.trim() !== query || S.section === 'guide') return;
    S.searchRes = res;
    renderBrowseResults();
  } catch (err) {
    if (err && err.name === 'AbortError' && searchAbort?.signal.aborted) return;
    if (mySeq === searchReqSeq) toast(err.message);
  }
}

async function runGuideSearch(query) {
  const mySeq = ++searchReqSeq;
  if (searchAbort) searchAbort.abort();
  searchAbort = new AbortController();
  S.guideLoading = true;
  S.guideError = null;
  S.guideRes = null;
  renderBrowseResults();
  try {
    const res = await req('/api/guide/search?q=' + encodeURIComponent(query), {
      signal: searchAbort.signal,
      timeoutMs: 65000
    });
    if (mySeq !== searchReqSeq || S.search.trim() !== query || S.section !== 'guide') return;
    S.guideLoading = false;
    S.guideRes = res;
    renderBrowseResults();
  } catch (err) {
    if (err && err.name === 'AbortError' && searchAbort?.signal.aborted) return;
    if (mySeq === searchReqSeq) {
      S.guideLoading = false;
      S.guideError = err.message || 'Erreur lors de la recherche dans le guide TV.';
      renderBrowseResults();
    }
  }
}

$('searchInput').oninput = (e) => {
  S.search = e.target.value;
  $('searchClear').classList.toggle('visible', Boolean(S.search));
  clearTimeout(S.searchTimer);
  const q = S.search.trim();
  if (!q) {
    if (searchAbort) searchAbort.abort();
    S.searchRes = null;
    S.guideRes = null;
    S.guideLoading = false;
    S.guideError = null;
    renderBrowseResults();
    return;
  }
  if (S.section === 'guide') {
    if (q.length < 2) {
      if (searchAbort) searchAbort.abort();
      S.guideRes = null;
      S.guideLoading = false;
      S.guideError = null;
      renderBrowseResults();
      return;
    }
    S.guideLoading = true;
    S.guideError = null;
    renderBrowseResults();
    S.searchTimer = setTimeout(() => void runGuideSearch(q), 340);
    return;
  }
  S.searchRes = null;
  renderBrowseResults();
  S.searchTimer = setTimeout(() => void runSearch(q), 260);
};
$('searchForm').onsubmit = (e) => {
  e.preventDefault();
  clearTimeout(S.searchTimer);
  const q = S.search.trim();
  $('searchInput').blur();
  if (!q) return;
  if (S.section === 'guide') {
    if (q.length >= 2) void runGuideSearch(q);
  } else {
    void runSearch(q);
  }
};
$('searchClear').onclick = () => {
  clearTimeout(S.searchTimer);
  if (searchAbort) searchAbort.abort();
  S.search = '';
  S.searchRes = null;
  S.guideRes = null;
  S.guideLoading = false;
  S.guideError = null;
  $('searchInput').value = '';
  $('searchClear').classList.remove('visible');
  renderBrowseResults();
};

$('targetSamsung').onclick = () => setTarget('samsung');
$('targetPc').onclick = () => setTarget('pc');
$('targetPhone').onclick = () => setTarget('phone');

$('sectionPills').querySelectorAll('.pill').forEach((p) => {
  p.onclick = () => {
    clearTimeout(S.searchTimer);
    if (searchAbort) searchAbort.abort();
    const prevQ = S.search.trim();
    S.searchMode = false;
    S.section = p.dataset.sec;
    S.selectedCat = '';
    S.searchRes = null;
    S.guideRes = null;
    S.guideLoading = false;
    S.guideError = null;
    $('tabBrowse').scrollTop = 0;
    if (S.section === 'guide') {
      updateSectionPills();
      if (prevQ.length >= 2) {
        void runGuideSearch(prevQ);
      } else {
        renderBrowseResults();
        $('searchInput').focus();
      }
      return;
    }
    S.search = '';
    $('searchInput').value = '';
    $('searchClear').classList.remove('visible');
    void loadSection(true);
  };
});

$('refreshBannerBtn').onclick = () => {
  $('refreshBanner').classList.remove('show');
  $('tabBrowse').scrollTop = 0;
  void loadSection(true);
};

/* --- Tabbar, mini-player, HLS, VLC, Refresh & Power wiring --- */
document.querySelectorAll('.tab[data-goto]').forEach((t) => (t.onclick = () => goNav(t.dataset.goto)));
$('miniOpen').onclick = () => switchTab('player');
$('miniToggle').onclick = () => {
  const screen = getActivePlayerScreen() || 'pc';
  const cur = screen === 'samsung' ? S.tizen.player : S.player;
  const nextPlaying = cur.state !== 'playing';
  $('miniToggle').textContent = nextPlaying ? '⏸' : '▶';
  void post('/api/player', { action: 'toggle', target: screen }).catch((e) => { toast(e.message); renderMini(); });
};
$('openRefresh').onclick = () => { renderRefreshUi(); openSheet('refreshSheet'); };
$('openPower').onclick = () => openSheet('powerSheet');

$('hlsSwitchVlc').onclick = () => {
  const payload = S.hls?.payload;
  const nextEp = S.hls?.nextEp || null;
  if (!payload) { closeSheets(); return; }
  closeSheets(false, true);
  void watchInVlc(payload, { nextEp });
};
$('hlsNextEpBtn').onclick = () => {
  const nxt = S.hls?.nextEp;
  if (!nxt) return;
  void watchInSafari(nxt.payload, { keepOpen: true, titleHint: nxt.titleHint || nxt.label, startSecs: nxt.startSecs || 0, nextEp: nxt.nextEp });
};
$('vlcNextEpBtn').onclick = () => {
  const nxt = S.vlcNext;
  if (!nxt) return;
  void watchInVlc(nxt.payload, { nextEp: nxt.nextEp });
};
$('hlsRetryBtn').onclick = () => {
  if (!S.hls?.payload) return;
  void watchInSafari(S.hls.payload, { keepOpen: true, titleHint: $('hlsTitle').textContent, startSecs: S.hls.startSecs || 0, audioOrder: S.hls.selectedAudio, nextEp: S.hls.nextEp });
};
$('hlsOverlayBtn').onclick = () => {
  $('hlsPlayOverlay').classList.remove('show');
  $('hlsVideo').play().catch(() => {});
};

{
  const hv = $('hlsVideo');
  const hsb = $('hlsSeekBar');
  hv.onplaying = () => {
    $('hlsPlayOverlay').classList.remove('show');
    $('hlsStatus').style.display = 'none';
  };
  hv.onpause = () => syncHlsProgress(true);
  hv.onended = () => {
    syncHlsProgress(true);
    if (S.hls?.nextEp) {
      $('hlsStatus').style.display = 'block';
      $('hlsStatus').className = 'hls-note';
      $('hlsStatus').textContent = 'Épisode terminé ! Touchez « ⏭ Suivant » pour lancer la suite.';
    }
  };
  hv.onerror = () => {
    if (!S.hls?.started || S.hls.preemptedByTv) return;
    $('hlsStatus').style.display = 'block';
    $('hlsStatus').className = 'hls-note err';
    $('hlsStatus').textContent = 'La lecture a été interrompue. Touchez « Réessayer » ou « Ouvrir dans VLC ».';
    $('hlsRetryBtn').style.display = 'flex';
  };
  hv.ontimeupdate = () => {
    if (!S.hls) return;
    syncHlsProgress(false);
    if (!S.hls.durationSecs) return;
    const abs = Math.min(S.hls.durationSecs, (S.hls.startSecs || 0) + Math.floor(hv.currentTime || 0));
    if (!hlsDragSeek) {
      hsb.value = String(abs);
      $('hlsTimeSummary').textContent = fmtTime(abs) + ' / ' + fmtTime(S.hls.durationSecs);
    }
  };
  const jumpHls = (delta) => {
    if (!S.hls?.payload || !S.hls.durationSecs) return;
    const cur = (S.hls.startSecs || 0) + Math.floor(hv.currentTime || 0);
    const target = Math.max(0, Math.min(Math.floor(S.hls.durationSecs) - 2, cur + delta));
    void watchInSafari(S.hls.payload, { keepOpen: true, titleHint: $('hlsTitle').textContent, startSecs: target, audioOrder: S.hls.selectedAudio, nextEp: S.hls.nextEp });
  };
  $('hlsBack15').onclick = () => jumpHls(-15);
  $('hlsFwd30').onclick = () => jumpHls(30);
  const hStart = () => { hlsDragSeek = true; };
  const hEnd = () => { hlsDragSeek = false; };
  hsb.addEventListener('pointerdown', hStart);
  hsb.addEventListener('touchstart', hStart, { passive: true });
  hsb.addEventListener('pointerup', hEnd);
  hsb.addEventListener('pointercancel', hEnd);
  hsb.addEventListener('touchend', hEnd);
  hsb.addEventListener('touchcancel', hEnd);
  hsb.oninput = (e) => {
    if (S.hls?.durationSecs) $('hlsTimeSummary').textContent = fmtTime(Number(e.target.value)) + ' / ' + fmtTime(S.hls.durationSecs);
  };
  hsb.onchange = (e) => {
    hlsDragSeek = false;
    if (!S.hls?.payload) return;
    const targetSecs = Math.max(0, Math.floor(Number(e.target.value) || 0));
    void watchInSafari(S.hls.payload, { keepOpen: true, titleHint: $('hlsTitle').textContent, startSecs: targetSecs, audioOrder: S.hls.selectedAudio, nextEp: S.hls.nextEp });
  };
  $('hlsAudioSel').onchange = (e) => {
    if (!S.hls?.payload) return;
    const nextAudio = Number(e.target.value);
    const curPos = (S.hls.startSecs || 0) + Math.floor(hv.currentTime || 0);
    void watchInSafari(S.hls.payload, { keepOpen: true, titleHint: $('hlsTitle').textContent, startSecs: S.hls.live ? 0 : curPos, audioOrder: nextAudio, nextEp: S.hls.nextEp });
  };
  window.addEventListener('pagehide', () => stopHlsPlayback(true));
}

$('vlcCopyBtn').onclick = async () => {
  if (!lastVlcStreamUrl) return;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(lastVlcStreamUrl);
      toast('Lien copié dans le presse-papiers');
      return;
    }
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = lastVlcStreamUrl;
  ta.readOnly = true;
  ta.setAttribute('inputmode', 'none');
  ta.setAttribute('contenteditable', 'false');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  ta.style.fontSize = '16px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  const range = document.createRange();
  range.selectNodeContents(ta);
  const sel = window.getSelection();
  if (sel) { sel.removeAllRanges(); sel.addRange(range); }
  ta.setSelectionRange(0, ta.value.length);
  let copied = false;
  try { copied = document.execCommand('copy'); } catch {}
  ta.remove();
  toast(copied ? 'Lien copié dans le presse-papiers' : 'Ouvrez « Aide & lien réseau brut » ci-dessous');
};

document.querySelectorAll('[data-ref]').forEach((b) => (b.onclick = async () => {
  if (b.disabled) return;
  try {
    const r = await post('/api/refresh', { target: b.dataset.ref });
    if (r.refresh) S.refresh = r.refresh;
    renderRefreshUi();
    toast('Mise à jour lancée…');
  } catch (e) { toast(e.message); }
}));

const PWR_TXT = {
  quit: 'Confirmer la fermeture de TV2026 ?',
  sleep: 'Confirmer la mise en veille du PC ?',
  shutdown: 'Confirmer l’extinction complète du PC ?'
};
document.querySelectorAll('[data-pwr]').forEach((b) => (b.onclick = () => {
  if (b.disabled) return;
  S.pendingPower = b.dataset.pwr;
  $('pwrConfirmTxt').textContent = PWR_TXT[S.pendingPower];
  $('pwrConfirm').style.display = 'block';
  $('pwrConfirm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}));
$('pwrCancel').onclick = () => { S.pendingPower = null; $('pwrConfirm').style.display = 'none'; };
$('pwrDo').onclick = () => void withBusy($('pwrDo'), async () => {
  if (!S.pendingPower) return;
  try {
    await post('/api/power', { action: S.pendingPower, confirm: true });
    toast('Commande envoyée');
    closeSheets();
  } catch (e) { toast(e.message); }
});

$('brandReconnect').onclick = () => {
  connectSse();
  void loadState();
  toast('Reconnexion à TV2026…');
};
{
  const ua = navigator.userAgent || '';
  const isIosSafari = /iPhone|iPad|iPod/i.test(ua) && !isStandalonePwa();
  let dismissed = false;
  try { dismissed = localStorage.getItem('tv2026_a2hs_dismissed') === '1'; } catch {}
  if (isIosSafari && !dismissed) $('a2hsTip').classList.add('show');
  $('a2hsDismiss').onclick = () => {
    $('a2hsTip').classList.remove('show');
    try { localStorage.setItem('tv2026_a2hs_dismissed', '1'); } catch {}
  };
}

updateTargetUi();
void loadState();
void loadSection(true);
connectSse();
renderPlayer();
</script>
</body>
</html>`
}
