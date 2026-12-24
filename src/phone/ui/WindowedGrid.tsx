/**
 * Une longue liste dont seules les rangées proches de l'écran sont rendues : des
 * milliers de titres gardent une page légère. Les éléments doivent tous avoir la
 * même hauteur ; la place des autres est réservée au pixel près, et le
 * défilement ne saute pas. Les colonnes et l'écart sont ceux de `className`.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Key,
  type ReactElement,
  type ReactNode
} from 'react'
import { windowRange } from '../lib/browse'

/** Ce qu'on rend avant d'avoir mesuré. */
const FIRST = 30
/** Ce qu'on prépare au-dessus et au-dessous de l'écran. */
const MARGIN_PX = 800
/** À cette distance de la fin, on demande la suite. */
const NEAR_PX = 900

interface Measure {
  from: number
  to: number
  /** Une rangée et son écart. */
  row: number
  columns: number
}

export function WindowedGrid<T>({
  items,
  itemKey,
  children,
  className,
  onNearEnd
}: {
  items: readonly T[]
  itemKey: (item: T) => Key
  children: (item: T) => ReactNode
  className: string
  onNearEnd: () => void
}): ReactElement {
  const grid = useRef<HTMLDivElement>(null)
  const [measure, setMeasure] = useState<Measure | null>(null)
  const count = items.length
  const nearEnd = useRef(onNearEnd)
  useLayoutEffect(() => {
    nearEnd.current = onNearEnd
  })

  const update = useCallback(() => {
    const el = grid.current!
    const scroller = el.closest('main')!
    const cell = el.firstElementChild
    if (!cell) return
    const style = getComputedStyle(el)
    const columns = style.display === 'grid' ? style.gridTemplateColumns.split(' ').length : 1
    const row = cell.getBoundingClientRect().height + (parseFloat(style.rowGap) || 0)
    const rows = Math.ceil(count / columns)
    const above = scroller.getBoundingClientRect().top - el.getBoundingClientRect().top
    const height = scroller.clientHeight
    const next = { ...windowRange({ above, height, row, rows, margin: MARGIN_PX }), row, columns }
    setMeasure((old) =>
      old &&
      old.from === next.from &&
      old.to === next.to &&
      old.row === next.row &&
      old.columns === next.columns
        ? old
        : next
    )
    if (rows * row - above - height < NEAR_PX) nearEnd.current()
  }, [count])

  useLayoutEffect(update, [update])

  useEffect(() => {
    const el = grid.current!
    const scroller = el.closest('main')!
    scroller.addEventListener('scroll', update, { passive: true })
    // Une rotation change la largeur, donc la hauteur des rangées.
    const observer = new ResizeObserver(update)
    observer.observe(el)
    observer.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [update])

  const rows = measure ? Math.ceil(count / measure.columns) : 0
  const from = measure ? Math.min(measure.from, Math.max(rows - 1, 0)) : 0
  const to = measure ? Math.min(measure.to, rows) : 0
  const shown = measure
    ? items.slice(from * measure.columns, to * measure.columns)
    : items.slice(0, FIRST)

  return (
    <div
      ref={grid}
      className={className}
      style={
        measure
          ? { paddingTop: from * measure.row, paddingBottom: (rows - to) * measure.row }
          : undefined
      }
    >
      {shown.map((item) => (
        <div key={itemKey(item)} className="min-w-0">
          {children(item)}
        </div>
      ))}
    </div>
  )
}
