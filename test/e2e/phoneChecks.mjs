/**
 * Les contrôles de mise en page de la page du téléphone. Chacun rend la liste de
 * ce qui ne va pas : vide, tout va bien.
 */
/* global document, innerWidth, innerHeight, NodeFilter, getComputedStyle */

/** Ce qui déborde en largeur ; la page elle-même ne doit jamais défiler de côté. */
export function findOverflow(page) {
  // Un téléphone dézoome une page trop large : `innerWidth` grandit avec elle, d'où la largeur demandée.
  return page.evaluate((width) => {
    const { scrollWidth } = document.documentElement
    if (scrollWidth === width && innerWidth === width) return []
    return [`la page fait ${Math.max(scrollWidth, innerWidth)} px pour un écran de ${width}`]
  }, page.viewportSize().width)
}

/**
 * Les textes visibles qui se recouvrent : deux boîtes dessinées qui se coupent
 * de plus de 3 px (les hauteurs de ligne serrées se frôlent). On ignore un texte
 * et celui de son propre ancêtre, et ce qu'une feuille ouverte couvre.
 */
export function findOverlaps(page) {
  return page.evaluate(() => {
    const TOLERANCE = 3
    const sheet = document.querySelector('[role="dialog"]')
    const cut = (r, by) => ({
      left: Math.max(r.left, by.left),
      top: Math.max(r.top, by.top),
      right: Math.min(r.right, by.right),
      bottom: Math.min(r.bottom, by.bottom)
    })
    const empty = (r) => r.right - r.left < 1 || r.bottom - r.top < 1

    const boxes = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.data.trim()
      const parent = node.parentElement
      if (!text || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        continue
      // Ce que les ancêtres (défilement, texte coupé) laissent voir.
      let view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
      for (let el = parent; el && el !== document.body; el = el.parentElement) {
        if (getComputedStyle(el).overflow !== 'visible')
          view = cut(view, el.getBoundingClientRect())
      }
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) {
        const box = cut(rect, view)
        if (!empty(box))
          boxes.push({ ...box, text, parent, inSheet: Boolean(sheet?.contains(parent)) })
      }
    }

    const found = new Set()
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        if (a.parent.contains(b.parent) || b.parent.contains(a.parent) || a.inSheet !== b.inSheet)
          continue
        const shared = cut(a, b)
        if (shared.right - shared.left > TOLERANCE && shared.bottom - shared.top > TOLERANCE) {
          found.add(`« ${a.text.slice(0, 40)} » et « ${b.text.slice(0, 40)} »`)
        }
      }
    })
    return [...found]
  })
}

/** Les boutons et champs visibles de moins de 44 × 44 px. */
export function findSmallTargets(page) {
  return page.evaluate(() => {
    const MIN = 44
    const targets = document.querySelectorAll(
      'button, a[href], input, select, textarea, [role="button"]'
    )
    return [...targets]
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width < MIN - 0.5 || r.height < MIN - 0.5)
      .map(({ el, r }) => {
        const name =
          el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30) || el.tagName
        return `« ${name} » fait ${Math.round(r.width)} × ${Math.round(r.height)}`
      })
  })
}

/** Les textes demandés qu'on ne voit pas en entier à l'écran. */
export function findHidden(page, labels) {
  return page.evaluate((wanted) => {
    const seen = (label) =>
      [...document.querySelectorAll('button, a, h1, h2, p')].some((el) => {
        if (el.textContent.trim() !== label || !el.checkVisibility({ visibilityProperty: true }))
          return false
        const r = el.getBoundingClientRect()
        const inside = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
        return inside && r.width > 0 && el.scrollWidth <= el.clientWidth + 1
      })
    return wanted.filter((label) => !seen(label)).map((label) => `« ${label} » n’est pas visible`)
  }, labels)
}
