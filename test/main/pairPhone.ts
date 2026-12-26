import { expect } from 'vitest'
import type { RemoteServerStatus } from '@shared/index'

/**
 * Appaire un téléphone d'essai par le code PIN, et rend son cookie. Pas par
 * l'adresse du QR code : CodeQL y suit le jeton lu sur le disque jusqu'à la requête.
 */
export async function pairPhone({
  baseUrl,
  pairingPin
}: Pick<RemoteServerStatus, 'baseUrl' | 'pairingPin'>): Promise<string> {
  const res = await fetch(`${baseUrl}/pair-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: pairingPin })
  })
  expect(res.status).toBe(200)
  return res.headers.get('set-cookie')!.split(';')[0]!
}
