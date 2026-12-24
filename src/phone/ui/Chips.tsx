import type { ReactElement } from 'react'
import { cn } from '@renderer/components/ui/cn'

/** Un choix parmi quelques-uns, sur une ligne qui défile si elle est trop longue. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange
}: {
  /** Ce qu'on choisit, pour le lecteur d'écran. */
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}): ReactElement {
  return (
    <div
      role="group"
      aria-label={label}
      data-scroll-x
      className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-1 pb-2.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'min-h-11 min-w-11 flex-none rounded-full border px-4 text-sm font-semibold whitespace-nowrap',
            option.value === value
              ? 'border-gray-100 bg-gray-100 text-gray-950'
              : 'border-gray-700 text-gray-300'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
