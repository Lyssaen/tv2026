/**
 * Sidebar source filter (under the logo), driving the multi-IPTV scope of #106:
 * Master, one secondary connection, or « Tout mixer » (Master + the secondary
 * connections included in the Mix). It only changes what Films, Séries, Direct,
 * Recherche and Accueil show: playback and downloads in progress keep running
 * on their own connection.
 *
 * Mouse and remote control: the menu is a focus boundary, Back / Échap / a click
 * outside close it and the selection returns to the switcher. With a single
 * connection there is nothing to filter: the button opens Réglages › Connexion.
 */

import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { setFocus } from '@noriginmedia/norigin-spatial-navigation'
import { FocusZone, useBackHandler, useFocusItem, useReturnFocus } from '../lib/remote/focus'
import { useConnections } from '../lib/connections'
import { scopeOptions, type ScopeOption } from '../lib/sourceScope'
import { cn, IconCheck, IconSettings } from './ui'

function ChevronDown({ size = 16 }: { size?: number }): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

export function SourceSwitcher({
  wide,
  onManage
}: {
  /** Desktop: full row with name + detail; TV: icon in the rail (label on focus). */
  wide: boolean
  /** Open Réglages › Connexion. */
  onManage: () => void
}): ReactElement | null {
  const { connections, hasMultiple, scope } = useConnections()
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const { ref, itemProps } = useFocusItem<HTMLButtonElement>({ focusKey: 'nav-source' })
  const open = anchor !== null

  const options = scopeOptions(connections)
  if (options.length === 0) return null
  const current = options.find((o) => o.scope === scope) ?? options[0]!

  const toggle = (): void => {
    if (open) setAnchor(null)
    else if (ref.current) setAnchor(ref.current.getBoundingClientRect())
  }

  const label = hasMultiple
    ? `Source affichée : ${current.name} (${current.detail}) — changer`
    : `Source IPTV : ${current.name} — gérer les connexions`

  return (
    <>
      <button
        ref={ref}
        {...itemProps}
        type="button"
        onClick={hasMultiple ? toggle : onManage}
        title={label}
        aria-label={label}
        aria-haspopup={hasMultiple ? 'menu' : undefined}
        aria-expanded={hasMultiple ? open : undefined}
        className={cn(
          'nav-button relative mb-3 flex shrink-0 items-center rounded-xl border border-gray-800 bg-surface-raised transition-colors hover:border-gray-700 hover:bg-white/[0.06]',
          wide ? 'h-14 w-full gap-3 px-2.5 text-left' : 'h-11 w-11 justify-center',
          open && 'border-accent/50'
        )}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2a1f35] text-sm font-bold text-accent-hover">
          {current.badge}
        </span>
        <span className="nav-label min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-gray-100">{current.name}</span>
          {wide && <span className="block truncate text-xs text-gray-400">{current.detail}</span>}
        </span>
        {wide && hasMultiple && (
          <span className="text-gray-400">
            <ChevronDown />
          </span>
        )}
      </button>
      {anchor && (
        <SourceMenu
          anchor={anchor}
          wide={wide}
          options={options}
          onClose={() => setAnchor(null)}
          onManage={() => {
            setAnchor(null)
            onManage()
          }}
        />
      )}
    </>
  )
}

function SourceMenu({
  anchor,
  wide,
  options,
  onClose,
  onManage
}: {
  anchor: DOMRect
  wide: boolean
  options: ScopeOption[]
  onClose: () => void
  onManage: () => void
}): ReactElement {
  const { scope, setScope } = useConnections()
  useReturnFocus()
  useBackHandler(onClose)
  const firstFocus = useRef(`source-item-${scope}`)
  useEffect(() => {
    setFocus(firstFocus.current)
  }, [])
  useEffect(() => {
    // Mouse users: Échap closes too (the remote's Back already does).
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Desktop: below the switcher; TV rail: to its right.
  const style = wide
    ? { left: anchor.left, top: anchor.bottom + 8, width: Math.max(anchor.width, 260) }
    : { left: anchor.right + 12, top: anchor.top, width: 280 }

  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <FocusZone
        focusKey="source-menu"
        boundary
        role="menu"
        aria-label="Source affichée"
        style={style}
        className="fade-in fixed max-h-[70vh] overflow-y-auto rounded-xl border border-white/10 bg-surface-raised p-1.5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
          Afficher le catalogue de
        </p>
        {options.map((o) => (
          <MenuButton
            key={o.scope}
            focusKey={`source-item-${o.scope}`}
            role="menuitemradio"
            ariaChecked={o.scope === scope}
            onClick={() => {
              onClose()
              setScope(o.scope)
            }}
          >
            <span className="flex w-5 justify-center text-accent">
              {o.scope === scope ? <IconCheck size={16} /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  'block truncate text-sm',
                  o.scope === scope ? 'font-semibold text-white' : 'text-gray-200'
                )}
              >
                {o.name}
              </span>
              <span className="block truncate text-xs text-gray-500">{o.detail}</span>
            </span>
          </MenuButton>
        ))}
        <p className="px-2.5 pb-1 pt-1.5 text-[11px] leading-snug text-gray-500">
          Les lectures et téléchargements en cours continuent.
        </p>
        <div className="my-1 h-px bg-white/10" />
        <MenuButton focusKey="source-item-manage" onClick={onManage}>
          <span className="flex w-5 justify-center text-gray-400">
            <IconSettings size={16} />
          </span>
          <span className="text-sm text-gray-200">Gérer les connexions…</span>
        </MenuButton>
      </FocusZone>
    </div>
  )
}

function MenuButton({
  focusKey,
  onClick,
  role = 'menuitem',
  ariaChecked,
  children
}: {
  focusKey: string
  onClick: () => void
  role?: 'menuitem' | 'menuitemradio'
  ariaChecked?: boolean
  children: ReactNode
}): ReactElement {
  const { ref, itemProps } = useFocusItem<HTMLButtonElement>({ focusKey })
  return (
    <button
      ref={ref}
      {...itemProps}
      type="button"
      role={role}
      aria-checked={ariaChecked}
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06] data-[remote-focus=true]:bg-white/[0.08]"
    >
      {children}
    </button>
  )
}
