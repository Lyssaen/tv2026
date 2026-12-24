import { describe, expect, it } from 'vitest'
import { nextLabel } from '@phone/lib/format'

describe('bouton de l’épisode suivant', () => {
  it('met le numéro devant le nom, qui peut être coupé', () => {
    expect(nextLabel('Les Hauts Plateaux S01E02')).toBe('Suivant : S01E02 · Les Hauts Plateaux')
    expect(nextLabel('Les Hauts Plateaux S01E02 - La crue')).toBe(
      'Suivant : S01E02 · Les Hauts Plateaux · La crue'
    )
    expect(nextLabel('S01E02')).toBe('Suivant : S01E02')
  })

  it('garde tel quel un titre sans numéro', () => {
    expect(nextLabel('La crue')).toBe('Suivant : La crue')
  })
})
