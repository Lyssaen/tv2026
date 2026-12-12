/**
 * Shared header pieces of the browse screens (Films, Séries, Direct): big
 * display title + count line, and the pill chips used for sorting / filters.
 */
import type { ReactElement, ReactNode } from 'react'
import type { AudioLang, LangFilter } from '@shared/index'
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

const AUDIO_OPTIONS: { value: AudioLang | null; label: string; title: string }[] = [
  {
    value: null,
    label: 'Toutes',
    title: 'Toutes les langues, y compris les titres sans indication'
  },
  { value: 'fr', label: 'VF', title: 'Version française (les titres MULTI en font partie)' },
  { value: 'vo', label: 'VO', title: 'Version originale (les titres MULTI en font partie)' },
  {
    value: 'multi',
    label: 'Multi',
    title: 'Plusieurs pistes audio (français et version originale)'
  }
]

/**
 * Langue (Toutes / VF / VO / Multi) + Sous-titres FR chips. Read from the
 * provider's title tags, or from the file's tracks once analysed.
 */
export function LangFilterChips({
  value,
  onChange,
  disabled = false,
  focusKeyPrefix
}: {
  value: LangFilter
  onChange: (next: LangFilter) => void
  disabled?: boolean
  /** Remote-control keys: `${prefix}-lang-<value>`, `${prefix}-subfr`. */
  focusKeyPrefix: string
}): ReactElement {
  const audio = value.audio ?? null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Langue">
        <span className="mr-1 text-[13px] text-gray-400">Langue</span>
        {AUDIO_OPTIONS.map((o) => (
          <span key={o.label} title={o.title}>
            <Chip
              focusKey={`${focusKeyPrefix}-lang-${o.value ?? 'all'}`}
              active={audio === o.value}
              disabled={disabled}
              onClick={() => onChange({ ...value, audio: o.value })}
            >
              {o.label}
            </Chip>
          </span>
        ))}
      </div>
      <span className="mx-1 h-5 w-px bg-gray-800" aria-hidden="true" />
      <div className="flex items-center gap-2" role="group" aria-label="Sous-titres">
        <span className="mr-1 text-[13px] text-gray-400">Sous-titres</span>
        <span title="Seulement les titres avec des sous-titres français (VOSTFR…)">
          <Chip
            focusKey={`${focusKeyPrefix}-subfr`}
            active={Boolean(value.subFr)}
            disabled={disabled}
            onClick={() => onChange({ ...value, subFr: !value.subFr })}
          >
            Sous-titres FR
          </Chip>
        </span>
      </div>
    </div>
  )
}
