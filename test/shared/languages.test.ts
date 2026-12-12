import { describe, expect, it } from 'vitest'
import {
  effectiveLanguages,
  languageBadgeLabel,
  languageName,
  languageTagsFor,
  languagesFromTracks,
  matchesLangFilter,
  normalizeLangCode,
  parseLanguageTags,
  tracksSummary,
  type MediaTrack,
  type MediaTracks
} from '../../src/shared/languages'

const fr = { audio: 'fr', subFr: false }
const vo = { audio: 'vo', subFr: false }
const vostfr = { audio: 'vo', subFr: true }
const multi = { audio: 'multi', subFr: false }
const none = { audio: null, subFr: false }

describe('parseLanguageTags', () => {
  it.each([
    ['Dune Part Two (2024) VF', fr],
    ['Dune.Part.Two.2024.VFF.1080p.WEB.x264', fr],
    ['Les Boys (1997) VFQ', fr],
    ['Oppenheimer 2023 TRUEFRENCH 1080p', fr],
    ['Barbie.2023.FRENCH.720p.WEBRip', fr],
    ['Avatar (2009) [VFI]', fr],
    ['Spider-Man VF2 2160p', fr],
    ['FR - Dune', fr],
    ['FR -Dune', fr],
    ['Fr - Le Comte de Monte-Cristo', fr],
    ['|FR| TF1 UHD', fr],
    ['[FR] Cheval TV HD', fr],
    ['FR. - Les Enfants du temps (2019)', fr],
    ['FR: Astérix et Obélix', fr],
    ['Le Prénom (FR)', fr],
    ['Intouchables FRENCH', fr],
    ['Version française - Le Roi Lion', fr]
  ])('%s → VF', (name, expected) => {
    expect(parseLanguageTags(name)).toEqual(expected)
  })

  it.each([
    ['Parasite (2019) VOSTFR', vostfr],
    ['Shogun S01E01 VOSTFR 1080p', vostfr],
    ['Perfect Days [VOST]', vostfr],
    ['Drive My Car 2021 SUBFRENCH 1080p', vostfr],
    ['FR - Godzilla Minus One VOSTFR', vostfr],
    ['Past Lives - vostfr', vostfr],
    ['Anatomie.2023.STFR.1080p', vostfr],
    ['Oldboy VOSTF', vostfr]
  ])('%s → VOSTFR', (name, expected) => {
    expect(parseLanguageTags(name)).toEqual(expected)
  })

  it.each([
    ['The Holdovers (2023) VO', vo],
    ['EN - The Bear', vo],
    ['|EN| Succession', vo],
    ['[ENG] Mad Max Fury Road', vo],
    ['Fargo.2014.ENGLISH.720p', vo],
    ['|US| CNN', vo],
    ['[UK] BBC One', vo],
    ['Le film - Version originale', vo]
  ])('%s → VO', (name, expected) => {
    expect(parseLanguageTags(name)).toEqual(expected)
  })

  it.each([
    ['Dune (2021) MULTI 2160p', multi],
    ['Dune.2021.MULTi.1080p.BluRay.x265', multi],
    ['Gladiator II MULTI-AUDIO', multi],
    ['FR - Wicked [MULTI]', multi],
    ['Top Gun Maverick VF + VO', multi],
    ['Alien Romulus [FR/EN]', multi],
    ['Le Mans 66 DUAL AUDIO', multi],
    ['Inception MULTIVF 1080p', multi]
  ])('%s → MULTI', (name, expected) => {
    expect(parseLanguageTags(name)).toEqual(expected)
  })

  it('keeps French subtitles on a MULTI release', () => {
    expect(parseLanguageTags('Dune MULTI VOSTFR')).toEqual({ audio: 'multi', subFr: true })
  })

  it.each([
    'Frozen (2013)',
    'FRANCE 2 HD',
    'Vostok 1',
    'The French Dispatch (2021)',
    'French Kiss',
    'The French Connection',
    'Us (2019)',
    'FR - Us (2019)',
    'Sing Street',
    'Vol au-dessus d’un nid de coucou',
    'Multiplicity',
    'Voyage au bout de l’enfer',
    'Enola Holmes',
    'Frankenstein',
    'Fra Diavolo',
    'Vfx Masters',
    'Les Visiteurs',
    'Forrest Gump',
    'Engrenages',
    'The English Patient',
    '',
    '   '
  ])('no tag in « %s »', (name) => {
    const got = parseLanguageTags(name)
    // "FR - Us" carries the FR prefix: French, never "US".
    if (name.startsWith('FR -')) expect(got).toEqual(fr)
    else expect(got).toEqual(none)
  })

  it('handles null / undefined', () => {
    expect(parseLanguageTags(null)).toEqual(none)
    expect(parseLanguageTags(undefined)).toEqual(none)
  })

  it('an explicit tag beats the provider FR prefix', () => {
    expect(parseLanguageTags('FR - Oppenheimer VO')).toEqual(vo)
    expect(parseLanguageTags('|FR| Parasite VOSTFR')).toEqual(vostfr)
  })

  it('does not take an all-caps title word for a tag', () => {
    expect(parseLanguageTags('THE FRENCH DISPATCH')).toEqual(none)
    expect(parseLanguageTags('THE FRENCH CONNECTION 1971 FRENCH')).toEqual(fr)
  })
})

describe('languageTagsFor (name + category)', () => {
  it('uses the category when the name has no explicit tag', () => {
    expect(languageTagsFor('FR - Shogun', 'FR - SÉRIES VOSTFR')).toEqual(vostfr)
    expect(languageTagsFor('Oppenheimer', 'FILMS MULTI')).toEqual(multi)
    expect(languageTagsFor('Oppenheimer', 'FR - FILMS ACTION')).toEqual(fr)
  })
  it('an explicit tag in the name wins over the category', () => {
    expect(languageTagsFor('Parasite VOSTFR', 'FR - FILMS')).toEqual(vostfr)
    expect(languageTagsFor('Dune VF', 'FILMS VOSTFR')).toEqual(fr)
  })
  it('the name prefix wins over a category prefix', () => {
    expect(languageTagsFor('EN - The Bear', 'FR - SÉRIES')).toEqual(vo)
  })
  it('unknown everywhere stays unknown', () => {
    expect(languageTagsFor('Oppenheimer', 'Action')).toEqual(none)
    expect(languageTagsFor('Oppenheimer', null)).toEqual(none)
  })
})

function track(lang: string | null, extra: Partial<MediaTrack> = {}): MediaTrack {
  return { lang, codec: 'aac', title: null, forced: false, default: false, ...extra }
}

describe('language codes', () => {
  it.each([
    ['fre', 'fr'],
    ['fra', 'fr'],
    ['FR', 'fr'],
    ['fr-CA', 'fr'],
    ['French', 'fr'],
    ['eng', 'en'],
    ['ger', 'de'],
    ['deu', 'de'],
    ['jpn', 'ja'],
    ['chi', 'zh'],
    ['nob', 'no'],
    ['und', null],
    ['mul', null],
    ['', null],
    [null, null],
    ['x-1', null]
  ])('%s → %s', (raw, code) => {
    expect(normalizeLangCode(raw)).toBe(code)
  })
  it('names languages in French', () => {
    expect(languageName('fr')).toBe('Français')
    expect(languageName('en')).toBe('Anglais')
    expect(languageName('de')).toBe('Allemand')
    expect(languageName('xx')).toBe('XX')
    expect(languageName(null)).toBe('Langue inconnue')
  })
})

describe('languagesFromTracks / effectiveLanguages', () => {
  const tracks = (audio: MediaTrack[], subtitles: MediaTrack[] = []): MediaTracks => ({
    audio,
    subtitles
  })
  it('derives VF / VO / MULTI from the audio tracks', () => {
    expect(languagesFromTracks(tracks([track('fr')])).audio).toBe('fr')
    expect(languagesFromTracks(tracks([track('en')])).audio).toBe('vo')
    expect(languagesFromTracks(tracks([track('fr'), track('en')])).audio).toBe('multi')
    expect(languagesFromTracks(tracks([track(null)])).audio).toBeNull()
  })
  it('French subtitles need a non-forced French track; none at all stays unknown', () => {
    expect(languagesFromTracks(tracks([track('en')], [track('fr')])).subFr).toBe(true)
    expect(languagesFromTracks(tracks([track('fr')], [track('fr', { forced: true })])).subFr).toBe(
      false
    )
    expect(languagesFromTracks(tracks([track('en')], [track('en')])).subFr).toBe(false)
    expect(languagesFromTracks(tracks([track('en')])).subFr).toBeNull()
  })
  it('probe data wins over the tags, the tags fill what it cannot tell', () => {
    expect(
      effectiveLanguages({ audio: 'fr', subFr: false }, tracks([track('fr'), track('en')]))
    ).toEqual(multi)
    // Burnt-in subtitles: no subtitle track, the VOSTFR tag stays.
    expect(effectiveLanguages({ audio: 'vo', subFr: true }, tracks([track('en')]))).toEqual(vostfr)
    expect(
      effectiveLanguages({ audio: 'vo', subFr: true }, tracks([track(null)], [track('en')]))
    ).toEqual(vo)
    expect(effectiveLanguages(fr as never, null)).toEqual(fr)
  })
})

describe('filters and labels', () => {
  it('VF and VO include MULTI; MULTI only MULTI', () => {
    expect(matchesLangFilter(multi as never, { audio: 'fr' })).toBe(true)
    expect(matchesLangFilter(multi as never, { audio: 'vo' })).toBe(true)
    expect(matchesLangFilter(fr as never, { audio: 'vo' })).toBe(false)
    expect(matchesLangFilter(fr as never, { audio: 'multi' })).toBe(false)
    expect(matchesLangFilter(none as never, { audio: null })).toBe(true)
    expect(matchesLangFilter(none as never, {})).toBe(true)
    expect(matchesLangFilter(vostfr as never, { subFr: true })).toBe(true)
    expect(matchesLangFilter(vo as never, { subFr: true })).toBe(false)
  })
  it('poster badge labels', () => {
    expect(languageBadgeLabel(fr as never)).toBe('VF')
    expect(languageBadgeLabel(vostfr as never)).toBe('VOSTFR')
    expect(languageBadgeLabel(vo as never)).toBe('VO')
    expect(languageBadgeLabel(multi as never)).toBe('MULTI')
    expect(languageBadgeLabel(none as never)).toBeNull()
  })
  it('summarises the tracks in French', () => {
    expect(
      tracksSummary({
        audio: [track('fr'), track('en'), track('fr')],
        subtitles: [track('fr', { forced: true }), track('fr')]
      })
    ).toEqual({ audio: 'Français, Anglais', subtitles: 'Français (forcés), Français' })
    expect(tracksSummary({ audio: [], subtitles: [] })).toEqual({
      audio: 'aucune piste',
      subtitles: 'aucun'
    })
  })
})
