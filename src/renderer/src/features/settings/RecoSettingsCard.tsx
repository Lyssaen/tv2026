/** Réglages › Recommandations: what they use, and a reset of « Pas intéressé ». */
import { useState, type ReactElement } from 'react'
import { api, unwrap, describeError } from '../../lib/ipc'
import { useToast } from '../../lib/toast'
import { Button } from '../../components/ui'

export function RecoSettingsCard(): ReactElement {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const reset = async (): Promise<void> => {
    setBusy(true)
    try {
      const { cleared } = unwrap(await api().reco.resetDismissed())
      toast.show(
        cleared > 0
          ? `${cleared} titre${cleared > 1 ? 's' : ''} pourra de nouveau être proposé.`
          : 'Aucun titre écarté.',
        'success'
      )
    } catch (e) {
      toast.show(describeError(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="rounded-2xl border border-gray-800 bg-surface-raised p-6">
      <h2 className="text-base font-medium text-gray-100">Recommandations</h2>
      <p className="mt-1 text-xs leading-relaxed text-gray-400">
        « Recommandé pour toi » et « Si tu aimes… » sont calculés sur ce PC, à partir de ce que tu
        regardes, de tes favoris et des catégories du catalogue. Rien n’est envoyé ailleurs.
      </p>
      <div className="mt-4">
        <Button variant="secondary" loading={busy} onClick={() => void reset()}>
          Réinitialiser les « Pas intéressé »
        </Button>
      </div>
    </section>
  )
}
