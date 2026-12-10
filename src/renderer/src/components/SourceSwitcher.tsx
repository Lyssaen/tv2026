/**
 * Sidebar IPTV source switcher (under the logo): shows the active source and
 * opens a small menu listing every source (check on the active one) plus
 * « Gérer les sources… ». Mouse and remote control: the menu is a focus
 * boundary, Back / Échap / a click outside close it and the selection returns
 * to the switcher.
 */

import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { setFocus } from '@noriginmedia/norigin-spatial-navigation'
import type { IptvSourceSummary } from '@shared/index'
import { FocusZone, useBackHandler, useFocusItem, useReturnFocus } from '../lib/remote/focus'
import { SOURCE_TYPE_LABEL, useSources } from '../lib/sources'
import { cn, IconCheck, IconSettings, Spinner } from './ui'

/** First letter of the source name, shown as its badge. */
function initial(name: string): string {
  return (name.trim()[0] ?? '?').toUpperCase()
}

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
  /** Desktop: full row with name + type; TV: icon in the rail (label on focus). */
  wide: boolean
  /** Open Réglages › Connexion. */
  onManage: () => void
}): ReactElement {
  const { active, state, switchingTo } = useSources()
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const { ref, itemProps } = useFocusItem<HTMLButtonElement>({ focusKey: 'nav-source' })
  const open = anchor !== null

  const toggle = (): void => {
    if (open) setAnchor(null)
    else if (ref.current) setAnchor(ref.current.getBoundingClientRect())
  }

  const name = active?.name ?? 'Aucune source'
  const typeLabel = active ? SOURCE_TYPE_LABEL[active.type] : 'À configurer'
  const label = active
    ? `Source IPTV : ${name} (${typeLabel}) — changer de source`
    : 'Aucune source IPTV — configurer une source'

  return (
    <>
      <button
        ref={ref}
        {...itemProps}
        type="button"
        onClick={state.sources.length === 0 ? onManage : toggle}
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          'nav-button relative mb-3 flex shrink-0 items-center rounded-xl border border-gray-800 bg-surface-raised transition-colors hover:border-gray-700 hover:bg-white/[0.06]',
          wide ? 'h-14 w-full gap-3 px-2.5 text-left' : 'h-11 w-11 justify-center',
          open && 'border-accent/50'
        )}
      >
        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold',
            active ? 'bg-[#2a1f35] text-accent-hover' : 'bg-white/[0.06] text-gray-400'
          )}
        >
          {switchingTo ? <Spinner size={14} /> : active ? initial(active.name) : '?'}
        </span>
        <span className="nav-label min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-gray-100">{name}</span>
          {wide && <span className="block truncate text-xs text-gray-400">{typeLabel}</span>}
        </span>
        {wide && (
          <span className="text-gray-400">
            <ChevronDown />
          </span>
        )}
      </button>
      {anchor && (
        <SourceMenu
          anchor={anchor}
          wide={wide}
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
  onClose,
  onManage
}: {
  anchor: DOMRect
  wide: boolean
  onClose: () => void
  onManage: () => void
}): ReactElement {
  const { state, activate, switchingTo } = useSources()
  useReturnFocus()
  useBackHandler(onClose)
  const firstFocus = useRef(`source-item-${state.activeId ?? state.sources[0]?.id ?? 'manage'}`)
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
        aria-label="Sources IPTV"
        style={style}
        className="fade-in fixed max-h-[70vh] overflow-y-auto rounded-xl border border-white/10 bg-surface-raised p-1.5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
          Sources IPTV
        </p>
        {state.sources.map((s) => (
          <SourceMenuItem
            key={s.id}
            source={s}
            active={s.id === state.activeId}
            switching={switchingTo === s.id}
            disabled={switchingTo !== null}
            onSelect={() => {
              onClose()
              activate(s.id)
            }}
          />
        ))}
        <div className="my-1 h-px bg-white/10" />
        <MenuButton focusKey="source-item-manage" onClick={onManage}>
          <span className="flex w-5 justify-center text-gray-400">
            <IconSettings size={16} />
          </span>
          <span className="text-sm text-gray-200">Gérer les sources…</span>
        </MenuButton>
      </FocusZone>
    </div>
  )
}

function SourceMenuItem({
  source,
  active,
  switching,
  disabled,
  onSelect
}: {
  source: IptvSourceSummary
  active: boolean
  switching: boolean
  disabled: boolean
  onSelect: () => void
}): ReactElement {
  return (
    <MenuButton
      focusKey={`source-item-${source.id}`}
      onClick={onSelect}
      disabled={disabled}
      role="menuitemradio"
      ariaChecked={active}
    >
      <span className="flex w-5 justify-center text-accent">
        {switching ? <Spinner size={14} /> : active ? <IconCheck size={16} /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-sm',
            active ? 'font-semibold text-white' : 'text-gray-200'
          )}
        >
          {source.name}
        </span>
        <span className="block truncate text-xs text-gray-500">
          {SOURCE_TYPE_LABEL[source.type]}
        </span>
      </span>
    </MenuButton>
  )
}

function MenuButton({
  focusKey,
  onClick,
  disabled,
  role = 'menuitem',
  ariaChecked,
  children
}: {
  focusKey: string
  onClick: () => void
  disabled?: boolean
  role?: 'menuitem' | 'menuitemradio'
  ariaChecked?: boolean
  children: ReactNode
}): ReactElement {
  const { ref, itemProps } = useFocusItem<HTMLButtonElement>({ focusKey, focusable: !disabled })
  return (
    <button
      ref={ref}
      {...itemProps}
      type="button"
      role={role}
      aria-checked={ariaChecked}
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06] disabled:opacity-50 data-[remote-focus=true]:bg-white/[0.08]"
    >
      {children}
    </button>
  )
}
