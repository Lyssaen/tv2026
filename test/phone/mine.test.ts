import { describe, expect, it } from 'vitest'
import type { LibraryResponse, ResumeItem } from '@shared/types/phoneApi'
import { libraryView, resumeCaption } from '@phone/lib/mine'

const movie = (
  libraryId: number,
  title: string,
  source: 'download' | 'extra',
  addedAt: number
) => ({
  libraryId,
  streamId: null,
  source,
  addedAt,
  title,
  image: null,
  sizeBytes: (3 - libraryId) * 100,
  progressPct: 0,
  resumeSecs: 0
})
const library: LibraryResponse = {
  movies: [movie(1, 'Zèbre', 'download', 10), movie(2, 'Alpha', 'extra', 20)],
  series: [
    { key: 's', seriesId: null, title: 'Mer', image: null, totalSizeBytes: 5, episodes: [] }
  ],
  others: [
    {
      libraryId: 3,
      kind: 'file',
      source: 'extra',
      addedAt: 1,
      seriesName: null,
      image: null,
      title: 'Bêta',
      sizeBytes: null
    }
  ]
}
const titles = (items: { title: string }[]) => items.map((i) => i.title)

describe('bibliothèque', () => {
  it('filtre les téléchargés et le NAS', () => {
    const nas = libraryView(library, 'nas', 'recent')
    expect([titles(nas.movies), titles(nas.series), titles(nas.others)]).toEqual([
      ['Alpha'],
      [],
      ['Bêta']
    ])
    const here = libraryView(library, 'downloads', 'recent')
    expect([titles(here.movies), titles(here.series), titles(here.others)]).toEqual([
      ['Zèbre'],
      ['Mer'],
      []
    ])
  })

  it('trie par date, nom ou taille sans toucher à la réponse', () => {
    expect(titles(libraryView(library, 'all', 'recent').movies)).toEqual(['Alpha', 'Zèbre'])
    expect(titles(libraryView(library, 'all', 'name').movies)).toEqual(['Alpha', 'Zèbre'])
    expect(titles(libraryView(library, 'all', 'size').movies)).toEqual(['Zèbre', 'Alpha'])
    expect(titles(library.movies)).toEqual(['Zèbre', 'Alpha'])
  })
})

describe('légende d’une reprise', () => {
  const item = (over: Partial<ResumeItem>) =>
    ({ positionSecs: 0, durationSecs: null, ...over }) as ResumeItem

  it('dit ce qui reste, l’épisode suivant ou la position', () => {
    expect(resumeCaption(item({ positionSecs: 1752, durationSecs: 3136 }))).toBe('Reste 23 min')
    expect(resumeCaption(item({ positionSecs: 2285, durationSecs: 6000 }))).toBe('Reste 1 h 02')
    expect(resumeCaption(item({ nextUp: true, durationSecs: 3000 }))).toBe('Épisode suivant')
    expect(resumeCaption(item({ positionSecs: 2285 }))).toBe('À 38:05')
  })
})
