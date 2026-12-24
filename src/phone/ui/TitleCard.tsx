import type { ReactElement, ReactNode } from 'react'
import { Poster } from '@renderer/components/ui/Poster'
import { ProgressBar } from '@renderer/components/ui/ProgressBar'

/** Une affiche et son titre. Prend la largeur de sa case (`TitleGrid`, `Rail`). */
export function TitleCard({
  title,
  image,
  caption,
  progress,
  onOpen
}: {
  title: string
  image: string | null
  /** Une raison ou un reste à voir, sur deux lignes au plus. */
  caption?: string
  /** 0 à 1. */
  progress?: number
  onOpen: () => void
}): ReactElement {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full min-w-0 rounded-[10px] text-left"
    >
      <span className="relative block overflow-hidden rounded-[10px]">
        <Poster src={image} alt="" className="aspect-[2/3] w-full" />
        {progress !== undefined && progress > 0 && (
          <span className="absolute inset-x-1.5 bottom-1.5 block">
            <ProgressBar value={progress} className="h-1! bg-black/60!" />
          </span>
        )}
      </span>
      <span className="mt-2 line-clamp-2 text-[13px] leading-[1.3] font-semibold hyphens-auto wrap-anywhere">
        {title}
      </span>
      {caption && (
        <span className="mt-0.5 line-clamp-2 text-xs leading-[1.35] hyphens-auto wrap-anywhere text-amber-300">
          {caption}
        </span>
      )}
    </button>
  )
}

export function TitleGrid({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="grid grid-cols-3 items-start gap-x-3 gap-y-3.5 px-4 min-[412px]:grid-cols-4 min-[640px]:grid-cols-5 min-[900px]:grid-cols-6">
      {children}
    </div>
  )
}
