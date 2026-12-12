import type { ReactElement } from 'react'
import { languageBadgeLabel, type AudioLang } from '@shared/index'
import { cn } from './ui'

const AUDIO_HINT: Record<AudioLang, string> = {
  fr: 'en français',
  vo: 'en version originale',
  multi: 'en plusieurs langues (français et version originale)'
}

/**
 * Poster badge of the audio language: VF / VO / VOSTFR / MULTI. Nothing when
 * unknown. Turquoise when it was read from the file itself (« Analyser »,
 * Bibliothèque), otherwise it comes from the provider's title tags.
 */
export function LanguageBadge({
  audio,
  subFr,
  probed = false,
  className
}: {
  audio: AudioLang | null | undefined
  subFr: boolean | undefined
  probed?: boolean
  className?: string
}): ReactElement | null {
  const label = languageBadgeLabel({ audio: audio ?? null, subFr: Boolean(subFr) })
  if (!label) return null
  const what = audio ? `Audio ${AUDIO_HINT[audio]}` : 'Langue inconnue'
  const subs = subFr ? ', sous-titres français' : ''
  return (
    <span
      className={cn(
        'rounded-md bg-gray-950/90 px-1.5 py-0.5 text-[11px] font-semibold tracking-wide',
        probed ? 'text-emerald-300' : 'text-gray-200',
        className
      )}
      title={`${what}${subs} — ${probed ? 'pistes lues dans le fichier' : 'd’après le titre chez le fournisseur'}`}
    >
      {label}
    </span>
  )
}
