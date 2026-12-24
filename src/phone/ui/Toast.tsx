import type { ReactElement } from 'react'
import { useToast } from '../lib/store'

/** Le message du moment, au-dessus du bas de la page et des feuilles. */
export function Toast(): ReactElement {
  const message = useToast()
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(160px+env(safe-area-inset-bottom))] z-30 flex justify-center short:bottom-20"
    >
      {message && (
        <p className="max-w-[420px] rounded-[10px] bg-gray-100 px-3.5 py-2 text-center text-[13px] font-semibold wrap-anywhere text-gray-950">
          {message}
        </p>
      )}
    </div>
  )
}
