/**
 * Shared header pieces of the browse screens (Films, Séries, Direct): big
 * display title + count line, and the pill chips used for sorting / filters.
 */
import type { ReactElement, ReactNode } from 'react'
import { useFocusItem } from '../../lib/remote/focus'
import { cn } from '../../components/ui'

/** Synthetic sidebar id of the « Pour toi » entry (local recommendations). */
export const FOR_YOU_CATEGORY_ID = '__for_you__'

export function BrowseTitle({
  title,
  subtitle,
  aside
}: {
  title: string
  subtitle?: ReactNode
  aside?: ReactNode
}): ReactElement {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="text-4xl font-extrabold leading-none">{title}</h1>
        {subtitle != null && <p className="text-sm text-gray-400">{subtitle}</p>}
      </div>
      {aside}
    </div>
  )
}

export function Chip({
  active,
  onClick,
  disabled = false,
  focusKey,
  children
}: {
  active: boolean
  onClick: () => void
  disabled?: boolean
  focusKey?: string
  children: ReactNode
}): ReactElement {
  const { ref, itemProps } = useFocusItem<HTMLButtonElement>({
    focusKey,
    focusable: !disabled
  })
  return (
    <button
      ref={ref}
      {...itemProps}
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'min-h-[38px] rounded-full px-3.5 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        active
          ? 'border border-gray-100 bg-gray-100 text-gray-950'
          : 'border border-gray-700 text-gray-300 hover:border-gray-500 hover:text-gray-100'
      )}
    >
      {children}
    </button>
  )
}
