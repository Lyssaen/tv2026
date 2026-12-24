/**
 * Essai de la page « Zapp » du téléphone dans un navigateur masqué, contre un PC
 * inventé (`phoneFixture.mjs`). `npm run test:phone` construit la page d'abord.
 *
 * Code de sortie 1 si un contrôle échoue. Captures dans `out/phone-shots/`.
 * `PHONE_CHROMIUM` : le navigateur à employer, sinon celui de Playwright.
 * `PHONE_ONLY` : ne lancer que les essais dont le nom contient ce texte.
 *
 * Ajouter un essai : `scenario('nom', { fixture, … }, async ({ page, … }) => { … })`.
 */
/* global process, console, URL, document, history, localStorage, getComputedStyle, innerHeight, PointerEvent */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'vite'
import { findHidden, findOverflow, findOverlaps, findSmallTargets } from './phoneChecks.mjs'
import { startPhoneFixture } from './phoneFixture.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SHOTS = join(ROOT, 'out/phone-shots')
const GALLERY = join(ROOT, 'out/phone-gallery')

const SIZES = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 844, height: 390 }
]
const PHONE = SIZES[1]
const SECTIONS = ['Accueil', 'Films', 'Séries', 'Direct', 'Mes titres']

const failures = []
let current = ''
function check(label, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures.push(`${current} : ${label}`)
}

// --- Contrôles de mise en page, à appeler sur chaque écran. ---
const nameOf = (page) => {
  const { width, height } = page.viewportSize()
  return `${width}×${height}`
}
const report = (label, problems) =>
  check(label, problems.length === 0, problems.slice(0, 5).join(' ; '))

async function expectNoOverflow(page) {
  report(`${nameOf(page)} : rien ne déborde`, await findOverflow(page))
}
async function expectNoOverlap(page) {
  report(`${nameOf(page)} : aucun texte n’en recouvre un autre`, await findOverlaps(page))
}
async function expectTouchTargets(page) {
  report(`${nameOf(page)} : boutons d’au moins 44 px`, await findSmallTargets(page))
}
async function expectVisible(page, labels) {
  report(`${nameOf(page)} : ${labels.join(', ')} visibles`, await findHidden(page, labels))
}
/** Les trois contrôles valables partout, et une capture à regarder. */
async function expectSoundLayout(page, shot) {
  // Les animations d'ouverture et les images finies.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {}))
    )
  )
  await page.evaluate(() => document.fonts.ready)
  await expectNoOverflow(page)
  await expectNoOverlap(page)
  await expectTouchTargets(page)
  await capture(page, shot)
}
const capture = (page, shot) =>
  page.screenshot({ path: join(SHOTS, `${shot}-${nameOf(page)}.png`) })

// --- Essais. ---
const scenarios = []
/**
 * Un essai a son PC inventé, sa page ouverte et son contexte neuf.
 * - `fixture` : options de `startPhoneFixture`
 * - `size` : une de `SIZES` ; `path` : `/zapp` ou une page de la galerie
 * - `clock` : l'heure du navigateur obéit à `page.clock`
 * - `allowErrors` : les erreurs de console attendues, en expression régulière
 */
function scenario(name, options, run) {
  scenarios.push({ name, run, size: PHONE, path: '/zapp', fixture: {}, ...options })
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const sheet = (page) => page.getByRole('dialog')
const phoneBack = (page) => page.evaluate(() => history.back())
/** Attend que `test` soit vrai ; rend `false` après 3 s au lieu de jeter. */
const until = (page, test, arg) =>
  page.waitForFunction(test, arg, { timeout: 3000 }).then(
    () => true,
    () => false
  )
const appears = (locator) =>
  locator.waitFor({ state: 'visible', timeout: 3000 }).then(
    () => true,
    () => false
  )
const vanishes = (locator) =>
  locator.waitFor({ state: 'detached', timeout: 3000 }).then(
    () => true,
    () => false
  )

// Un contrôle qui ne sait pas échouer ne prouve rien : on abîme la page exprès.
/** Ce que `find` trouve sur la page abîmée par `BROKEN[name]`, si elle était saine avant. */
async function findBroken(page, name, find) {
  const before = await find(page)
  const style = await page.addStyleTag({ url: `/broken/${name}.css` })
  const during = await find(page)
  await style.evaluate((el) => el.remove())
  return before.length === 0 ? during : []
}
async function expectCaught(page, label, name, find) {
  const found = await findBroken(page, name, find)
  check(`${label} : vu`, found.length > 0, found[0])
}
const findHiddenSections = (page) => findHidden(page, SECTIONS)

scenario('les contrôles savent échouer', {}, async ({ page, fixture }) => {
  await button(page, 'Direct').waitFor()
  await expectCaught(page, 'page trop large', 'overflow', findOverflow)
  await expectCaught(page, 'contenu trop large', 'wideContent', findOverflow)
  await expectCaught(page, 'en-tête trop large', 'wideHeader', findOverflow)
  await expectCaught(page, 'textes qui se recouvrent', 'overlap', findOverlaps)
  await expectCaught(page, 'bouton trop petit', 'targets', findSmallTargets)
  await expectCaught(page, 'bouton coupé', 'cutTargets', findSmallTargets)
  await expectCaught(page, 'rubrique hors de l’écran', 'hidden', findHiddenSections)
  await expectCaught(page, 'rubrique couverte', 'covered', findHiddenSections)

  await button(page, 'Écran de lecture : TV').click()
  await sheet(page).waitFor()
  await page.waitForTimeout(320)
  check('rubriques sous une feuille : vu', (await findHiddenSections(page)).length > 0)
  await expectCaught(page, 'feuille trop large', 'wideSheet', findOverflow)
  await expectCaught(page, 'textes d’une feuille qui se recouvrent', 'sheet', findOverlaps)
  await showToast(page, fixture)
  await expectCaught(page, 'message sur le texte d’une feuille', 'toast', findOverlaps)
})

/** Fait afficher un message par la page : la fin d'une mise à jour du catalogue. */
async function showToast(page, fixture) {
  const refresh = { target: 'all', step: null, error: null, finishedAt: null }
  fixture.sse('refresh', { ...refresh, running: true, summary: null })
  fixture.sse('refresh', { ...refresh, running: false, summary: 'Catalogue à jour.' })
  await page.getByText('Catalogue à jour.').waitFor()
}

for (const longTitles of [false, true]) {
  const kind = longTitles ? 'longs' : 'courts'
  for (const size of SIZES) {
    scenario(`cadre, titres ${kind}`, { size, fixture: { longTitles } }, async ({ page }) => {
      await page.getByText('En lecture sur la TV').waitFor()
      await expectVisible(page, SECTIONS)
      await expectSoundLayout(page, `accueil-${kind}`)
      await button(page, 'Écran de lecture : TV').click()
      await sheet(page).waitFor()
      await expectSoundLayout(page, `ecrans-${kind}`)
    })

    scenario(
      `composants, titres ${kind}`,
      { size, path: longTitles ? '/gallery-long' : '/gallery' },
      async ({ page }) => {
        await page.getByText('En lecture sur la TV').waitFor()
        await expectSoundLayout(page, `composants-${kind}`)
        const steps = await page.evaluate(() => {
          const main = document.querySelector('main')
          return Math.ceil((main.scrollHeight - main.clientHeight) / main.clientHeight)
        })
        for (let step = 1; step <= steps; step++) {
          await page.evaluate((n) => {
            const main = document.querySelector('main')
            main.scrollTop = n * main.clientHeight
          }, step)
          report(
            `${nameOf(page)} : bas de page ${step}, aucun recouvrement`,
            await findOverlaps(page)
          )
          await capture(page, `composants-${kind}-${step}`)
        }
      }
    )
  }
}

scenario('navigation', {}, async ({ page, fixture }) => {
  const address = `${fixture.url}/zapp`
  const length = await page.evaluate(() => history.length)
  for (const name of ['Films', 'Séries', 'Direct']) await button(page, name).click()
  check(
    'les rubriques ne remplissent pas l’historique',
    (await page.evaluate(() => history.length)) === length
  )
  const marked = () => page.locator('[aria-current="page"]').textContent()
  check('la rubrique ouverte est marquée', (await marked()) === 'Direct')
  check(
    'la recherche annonce sa portée',
    await appears(button(page, 'Rechercher : Chaîne ou programme…'))
  )
  await capture(page, 'direct')

  await button(page, 'Télécommande').click()
  check('la télécommande est une page', await appears(button(page, 'Retour')))
  await button(page, 'Écran de lecture : TV').click()
  await sheet(page).waitFor()
  check('l’adresse ne change pas', page.url() === address, page.url())

  await page.reload()
  check('rechargée, la feuille est encore ouverte', await appears(sheet(page)))
  await phoneBack(page)
  check('Retour ferme la feuille', await vanishes(sheet(page)))
  check('… et garde la page', await button(page, 'Retour').isVisible())
  await phoneBack(page)
  check('Retour revient à la rubrique', await appears(button(page, 'Direct')))
  check('… la même qu’avant', (await marked()) === 'Direct')

  await page.goForward()
  check('Suivant rouvre la page', await appears(button(page, 'Retour')))
  await button(page, 'Retour').click()
  check('le bouton Retour de la page aussi', await appears(button(page, 'Direct')))
  check('l’adresse n’a toujours pas changé', page.url() === address, page.url())
})

scenario(
  'jeton d’appairage dans l’adresse',
  { path: '/?pair=invente' },
  async ({ page, fixture }) => {
    await button(page, 'Accueil').waitFor()
    check('il en est retiré', page.url() === `${fixture.url}/`, page.url())
  }
)

scenario('hauteur de défilement', { path: '/gallery-late' }, async ({ page }) => {
  const open = button(page, 'Souvenirs de juillet Enregistrement, 700 Mo')
  const top = () => page.evaluate(() => document.querySelector('main').scrollTop)
  await open.waitFor()
  await open.scrollIntoViewIfNeeded()
  const before = await top()
  await open.click()
  await page.getByText('Une fiche').waitFor()
  check('la fiche s’ouvre en haut', before > 200 && (await top()) === 0, `${before} px avant`)
  await phoneBack(page)
  await until(page, (y) => Math.abs(document.querySelector('main').scrollTop - y) < 2, before)
  check(
    'la page revient à la même hauteur, contenu en retard',
    Math.abs((await top()) - before) < 2,
    `${await top()} px`
  )
  await page.reload()
  await until(page, (y) => Math.abs(document.querySelector('main').scrollTop - y) < 2, before)
  check('… et après un rechargement', Math.abs((await top()) - before) < 2, `${await top()} px`)
})

scenario('feuille', {}, async ({ page }) => {
  const opener = button(page, 'Écran de lecture : TV')
  await opener.waitFor()
  const reopen = async () => {
    await opener.focus()
    await page.keyboard.press('Enter')
    await sheet(page).waitFor()
    await page.waitForTimeout(320)
  }
  const drag = async (distance) => {
    const box = await sheet(page).boundingBox()
    await page.mouse.move(box.x + 60, box.y + 30)
    await page.mouse.down()
    await page.mouse.move(box.x + 60, box.y + 30 + distance, { steps: 5 })
    await page.mouse.up()
  }

  await reopen()
  check('elle prend le focus', await sheet(page).evaluate((el) => el === document.activeElement))
  check(
    'la page derrière est inerte',
    await until(page, () => document.querySelector('main').closest('[inert]') !== null)
  )
  await page.keyboard.press('Escape')
  check('Échap la ferme', await vanishes(sheet(page)))
  check(
    'le focus revient au bouton',
    await until(
      page,
      () => document.activeElement?.getAttribute('aria-label') === 'Écran de lecture : TV'
    )
  )

  await reopen()
  await page.mouse.click(190, 60)
  check('un appui à côté la ferme', await vanishes(sheet(page)))
  await reopen()
  await drag(40)
  await page.waitForTimeout(100)
  const { y, height } = await sheet(page).boundingBox()
  const screen = await page.evaluate(() => innerHeight)
  check('un petit glissement ne la ferme pas', Math.abs(y + height - screen) < 1)
  await drag(160)
  check('un grand glissement la ferme', await vanishes(sheet(page)))
  await reopen()
  await sheet(page).getByRole('button', { name: 'Fermer' }).dblclick()
  check(
    'un double appui ne ferme que la feuille',
    (await vanishes(sheet(page))) && (await opener.isVisible())
  )

  await button(page, 'Menu').click()
  check('le menu s’ouvre', await appears(sheet(page).getByRole('heading', { name: 'Menu' })))
})

scenario('focus autour des feuilles', { path: '/gallery' }, async ({ page }) => {
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement
      return el.getAttribute('aria-label') ?? el.tagName
    })
  const closed = async () => {
    await page.keyboard.press('Escape')
    await vanishes(sheet(page))
    await page.waitForTimeout(50)
  }
  const opener = button(page, 'Écran de lecture : TV')
  await opener.focus()
  await page.keyboard.press('Enter')
  await sheet(page).getByRole('button', { name: 'Remplacer' }).click()
  await sheet(page).getByRole('heading', { name: 'Seconde feuille' }).waitFor()
  check(
    'la feuille qui en remplace une prend le focus',
    await sheet(page).evaluate((el) => el === document.activeElement)
  )
  await closed()
  check(
    'fermée, elle le rend au premier bouton',
    (await focused()) === 'Écran de lecture : TV',
    await focused()
  )

  await opener.click()
  await sheet(page).waitFor()
  await page.reload()
  await sheet(page).waitFor()
  await closed()
  check('après un rechargement, il va au contenu', (await focused()) === 'MAIN', await focused())
})

scenario('deux doigts sur une feuille', {}, async ({ page }) => {
  await button(page, 'Menu').click()
  await sheet(page).waitFor()
  await page.waitForTimeout(320)
  const moved = await sheet(page).evaluate((panel) => {
    const handle = panel.firstElementChild
    handle.setPointerCapture = () => {}
    const fire = (type, pointerId, clientY) =>
      handle.dispatchEvent(new PointerEvent(type, { pointerId, clientY, bubbles: true }))
    fire('pointerdown', 1, 100)
    fire('pointermove', 1, 130)
    fire('pointerdown', 2, 400)
    fire('pointermove', 2, 600)
    fire('pointerup', 2, 600)
    const { transform } = panel.style
    fire('pointerup', 1, 130)
    return transform
  })
  check('seul le premier la déplace', moved === 'translateY(30px)', moved)
  await page.waitForTimeout(100)
  check('le second ne la ferme pas', await sheet(page).isVisible())
})

scenario('message pendant une feuille', {}, async ({ page, fixture }) => {
  await button(page, 'Écran de lecture : TV').click()
  await sheet(page).waitFor()
  const row = sheet(page).getByRole('button', { name: /^PC/ })
  await page.waitForTimeout(320)
  const before = (await row.boundingBox()).y
  await showToast(page, fixture)
  await expectSoundLayout(page, 'message-feuille')
  check('les lignes ne bougent pas', Math.abs((await row.boundingBox()).y - before) < 1)
})

scenario('programme en cours', { path: '/gallery', clock: true }, async ({ page }) => {
  const bar = page.getByRole('button', { name: /^1 ?Chaîne Une/ }).locator('[style*="width"]')
  const width = () => bar.evaluate((el) => parseFloat(el.style.width))
  await bar.waitFor()
  const before = await width()
  await page.clock.runFor(10 * 60_000)
  const after = await width()
  check('la barre avance seule', before > 20 && after - before > 20, `${before} % puis ${after} %`)
  const empty = page.getByRole('button', { name: /^3 ?Durée nulle/ })
  check(
    'sans durée, pas de barre',
    (await empty.count()) === 1 && (await empty.locator('[style]').count()) === 0
  )
})

scenario('choix de l’écran', { fixture: { tvOnline: false } }, async ({ page, fixture }) => {
  await button(page, 'Écran de lecture : PC').click()
  await sheet(page).waitFor()
  check(
    'la TV éteinte dit quoi faire',
    await appears(sheet(page).getByText('Hors ligne. Ouvre Zapp sur la TV.'))
  )
  check(
    'le PC est coché',
    (await sheet(page).locator('[aria-pressed="true"]').textContent()).startsWith('PC')
  )
  await expectSoundLayout(page, 'ecrans-tv-eteinte')
  await sheet(page)
    .getByRole('button', { name: /^Ce téléphone/ })
    .click()
  check('le choix ferme la feuille', await vanishes(sheet(page)))
  check('le bouton du haut suit', await appears(button(page, 'Écran de lecture : Téléphone')))
  check(
    'le choix est retenu',
    (await page.evaluate(() => localStorage.getItem('tv2026_target'))) === 'phone'
  )
  fixture.sse('tizen', {
    online: true,
    lastSeenAt: Date.now(),
    player: { active: false, state: 'idle' }
  })
  await page.reload()
  check(
    '… et la page rechargée le garde',
    await appears(button(page, 'Écran de lecture : Téléphone'))
  )
})

scenario('lecture en cours', {}, async ({ page, fixture }) => {
  await page.getByText('En lecture sur la TV').waitFor()
  await button(page, 'Pause').click()
  check('la pause se voit', await appears(page.getByText('En pause sur la TV')))
  const sent = fixture.calls.filter((c) => c.path === '/api/player').map((c) => c.body)
  check(
    'elle part vers la TV, une fois',
    JSON.stringify(sent) === JSON.stringify([{ action: 'toggle', target: 'samsung' }]),
    JSON.stringify(sent)
  )
  const pc = { state: 'playing', title: 'Trois Sommets', positionSecs: 10, durationSecs: 6000 }
  fixture.sse('player', pc)
  await page.waitForTimeout(100)
  check('la TV passe avant le PC', await page.getByText('En pause sur la TV').isVisible())
  fixture.sse('tizen', {
    online: false,
    lastSeenAt: null,
    player: { active: false, state: 'idle' }
  })
  check('puis le PC', await appears(page.getByText('En lecture sur le PC')))
  await page.getByText('Trois Sommets').click()
  check('toucher le titre ouvre la télécommande', await appears(button(page, 'Retour')))
  await phoneBack(page)
  fixture.sse('player', { ...pc, state: 'idle', title: null })
  check('sans lecture, la ligne disparaît', await vanishes(page.getByText('Trois Sommets')))
  await capture(page, 'accueil-sans-lecture')
})

scenario(
  'lancement attendu',
  { path: '/gallery-pending', fixture: { empty: true } },
  async ({ page }) => {
    check('le bas l’annonce', await appears(page.getByText('Lancement sur la TV…')))
    await capture(page, 'lancement')
  }
)

scenario(
  'commande refusée',
  { fixture: { failing: ['/api/player'] }, allowErrors: /500/ },
  async ({ page }) => {
    await button(page, 'Pause').click()
    check('le message du PC s’affiche', await appears(page.getByText('Erreur interne.')))
    check('le bouton resert', await button(page, 'Pause').isEnabled())
    await capture(page, 'message')
  }
)

scenario('PC injoignable', { allowErrors: /ERR_|Failed to load/ }, async ({ page, fixture }) => {
  const banner = page.getByText('PC injoignable. Nouvelle tentative…')
  await page.getByText('En lecture sur la TV').waitFor()
  check('pas de bandeau tant que tout va bien', !(await banner.isVisible()))
  await fixture.pause()
  check('le bandeau s’affiche', await appears(banner))
  await expectSoundLayout(page, 'pc-injoignable')
  await fixture.resume()
  check('il part au retour du PC', await vanishes(banner))
})

scenario('animations réduites', { reducedMotion: 'reduce' }, async ({ page }) => {
  await button(page, 'Menu').click()
  await sheet(page).waitFor()
  const name = await sheet(page).evaluate((el) => getComputedStyle(el).animationName)
  check('la feuille s’ouvre sans animation', name === 'none', name)
  const zoom = await page.locator('meta[name="viewport"]').getAttribute('content')
  check('le zoom reste permis', !/maximum-scale|user-scalable/.test(zoom), zoom)
})

// --- Déroulement. ---
const BROKEN = {
  overlap: 'nav button:nth-child(2) { transform: translateX(-40px) }',
  sheet: '[role="dialog"] button + button { margin-top: -50px }',
  targets: 'nav button { min-height: 30px }',
  cutTargets: 'nav { height: 20px; overflow: hidden }',
  overflow: 'body { width: 120vw }',
  wideContent: 'main p { min-width: 900px }',
  wideHeader: 'nav { width: 600px }',
  wideSheet: '[role="dialog"] button { min-width: 900px }',
  hidden: 'nav { transform: translateX(60px) }',
  covered: 'header::after { content: ""; position: fixed; inset: 0; z-index: 50 }',
  toast: '[data-toast] { position: fixed; bottom: 100px; left: 60px }'
}

const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml'
}

/** La galerie des composants, construite comme la page mais jamais livrée. */
async function addGallery() {
  await build({
    configFile: join(ROOT, 'vite.phone.config.ts'),
    root: fileURLToPath(new URL('./phoneGallery', import.meta.url)),
    logLevel: 'error',
    build: { outDir: GALLERY, emptyOutDir: true }
  })
  const files = readdirSync(GALLERY).map((name) => [name, readFileSync(join(GALLERY, name))])
  return (extras) => {
    for (const [name, body] of files) {
      if (name === 'index.html') {
        for (const variant of ['', '-long', '-late', '-pending']) {
          extras.set(`/gallery${variant}`, { body, type: 'text/html' })
        }
      } else extras.set(`/phone-assets/${name}`, { body, type: TYPES[extname(name)] })
    }
  }
}

/** Le navigateur de Playwright, ou à défaut la version masquée la plus récente du cache. */
function browserPath() {
  if (process.env.PHONE_CHROMIUM) return process.env.PHONE_CHROMIUM
  if (existsSync(chromium.executablePath())) return undefined
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), '.cache/ms-playwright')
  const [latest] = (existsSync(cache) ? readdirSync(cache) : [])
    .filter((dir) => dir.startsWith('chromium_headless_shell-'))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    .map((dir) => join(cache, dir, 'chrome-headless-shell-linux64/chrome-headless-shell'))
    .filter(existsSync)
  return latest
}

rmSync(SHOTS, { recursive: true, force: true })
mkdirSync(SHOTS, { recursive: true })
const started = Date.now()
const serveGallery = await addGallery()
const executablePath = browserPath()
const browser = await chromium.launch({ headless: true, executablePath })
console.log(`Navigateur ${browser.version()}${executablePath ? ` (${executablePath})` : ''}`)

try {
  for (const s of scenarios) {
    if (process.env.PHONE_ONLY && !s.name.includes(process.env.PHONE_ONLY)) continue
    current = `${s.name} (${s.size.width}×${s.size.height})`
    const from = Date.now()
    console.log(`\n${current}`)
    const fixture = await startPhoneFixture(s.fixture)
    serveGallery(fixture.extras)
    for (const [name, body] of Object.entries(BROKEN)) {
      fixture.extras.set(`/broken/${name}.css`, { body, type: 'text/css' })
    }
    const context = await browser.newContext({
      viewport: s.size,
      isMobile: true,
      hasTouch: true,
      reducedMotion: s.reducedMotion
    })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    if (s.clock) await page.clock.install()
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(String(e)))
    try {
      await page.goto(fixture.url + s.path)
      await s.run({ page, fixture, context })
    } catch (e) {
      check('l’essai va au bout', false, e.message.split('\n')[0])
      await capture(page, `echec-${s.name}`).catch(() => {})
    }
    const unexpected = errors.filter((text) => !s.allowErrors?.test(text))
    check('aucune erreur de console ni de CSP', unexpected.length === 0, unexpected[0])
    await context.close()
    await fixture.close()
    console.log(`  ${((Date.now() - from) / 1000).toFixed(1)} s`)
  }
} finally {
  await browser.close()
}

console.log(`\n${((Date.now() - started) / 1000).toFixed(1)} s, captures dans ${SHOTS}`)
if (failures.length) {
  console.error(`\n${failures.length} contrôle(s) en échec :\n- ${failures.join('\n- ')}`)
  process.exit(1)
}
console.log('Tous les contrôles passent.')
