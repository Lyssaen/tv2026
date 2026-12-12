/**
 * Audio language / subtitles of a title, shared by main and renderer.
 *
 * Two sources, the second one winning when it knows:
 *  1. Provider tags in the title or its category ("VF", "VOSTFR", "MULTi",
 *     "[FR]", "|EN|"…), free and instant for the whole catalogue
 *     (`parseLanguageTags` / `languageTagsFor`).
 *  2. The real tracks read from the file ("Analyser", Bibliothèque files),
 *     see `languagesFromTracks`.
 *
 * Pure (no Node, no DOM): unit-tested with many real-looking names.
 */

/** Spoken language of a title: French, original version (not French), several. */
export type AudioLang = 'fr' | 'vo' | 'multi'

export interface LangTags {
  audio: AudioLang | null
  /** French subtitles (VOSTFR, SUBFRENCH…). */
  subFr: boolean
}

/** Filter of the Films / Séries / Bibliothèque screens. */
export interface LangFilter {
  /** null = « Toutes ». 'fr' and 'vo' also match 'multi'. */
  audio?: AudioLang | null
  /** Only titles with French subtitles. */
  subFr?: boolean
}

/** One audio or subtitle track read from the file. */
export interface MediaTrack {
  /** Normalised language code ("fr", "en", "de"…; ISO 639-1 when known), null = undetermined. */
  lang: string | null
  /** Codec name as reported by the probe ("aac", "eac3", "subrip"…). */
  codec: string | null
  title: string | null
  forced: boolean
  default: boolean
}

export interface MediaTracks {
  audio: MediaTrack[]
  subtitles: MediaTrack[]
}

/**
 * Bump when the tag rules change: rows parsed by an older version are parsed
 * again at the next start (cheap SQL/JS backfill, see store/langBackfill).
 */
export const LANG_TAGS_VERSION = 1

// ---------------------------------------------------------------------------
// Level 1: provider tags
// ---------------------------------------------------------------------------

type Signal = 'fr' | 'vo' | 'multi' | 'subs'

/** Unambiguous release tags: they count anywhere in the name (whole word, any case). */
const STRONG: Record<string, Signal[]> = {
  VF: ['fr'],
  VFF: ['fr'],
  VFQ: ['fr'],
  VFI: ['fr'],
  VF2: ['fr'],
  TRUEFRENCH: ['fr'],
  VO: ['vo'],
  VOST: ['vo', 'subs'],
  VOSTFR: ['vo', 'subs'],
  VOSTFRA: ['vo', 'subs'],
  VOSTF: ['vo', 'subs'],
  STFR: ['vo', 'subs'],
  SUBFR: ['vo', 'subs'],
  SUBFRENCH: ['vo', 'subs'],
  MULTI: ['multi'],
  MULTIAUDIO: ['multi'],
  MULTILANG: ['multi'],
  MULTIVF: ['multi']
}

/**
 * Words that are ALSO ordinary words or title words ("The French Dispatch",
 * "Us"): they count only where a tag sits — between brackets/pipes, as the
 * leading "FR - " prefix, after the year (scene names), or as the last word
 * written in capitals.
 */
const WEAK: Record<string, Signal> = {
  FR: 'fr',
  FRENCH: 'fr',
  EN: 'vo',
  ENG: 'vo',
  ENGLISH: 'vo',
  US: 'vo',
  UK: 'vo'
}
/** Weak tags too risky after a year or at the end ("2012 Us", "Sing Street UK"). */
const WEAK_BRACKET_ONLY = new Set(['US', 'UK'])

const OPENERS = '[({|/+'
const CLOSERS = '])}|/+'
const YEAR = /^(19|20)\d{2}$/

interface Token {
  text: string
  upper: string
  start: number
  end: number
}

function tokenize(name: string): Token[] {
  const out: Token[] = []
  for (const m of name.matchAll(/[\p{L}\p{N}]+/gu)) {
    const text = m[0]
    out.push({ text, upper: text.toUpperCase(), start: m.index, end: m.index + text.length })
  }
  return out
}

function charBefore(s: string, i: number): string {
  let j = i - 1
  while (j >= 0 && s[j] === ' ') j--
  return j >= 0 ? s[j]! : ''
}

function charAfter(s: string, i: number): string {
  let j = i
  while (j < s.length && s[j] === ' ') j++
  return j < s.length ? s[j]! : ''
}

interface Detailed {
  tags: LangTags
  /** 2 = strong tag, 1 = weak tag only, 0 = nothing found. */
  strength: 0 | 1 | 2
}

function resolve(signals: Set<Signal>): LangTags {
  const subFr = signals.has('subs')
  if (signals.has('multi') || (signals.has('fr') && signals.has('vo'))) {
    return { audio: 'multi', subFr }
  }
  if (signals.has('fr')) return { audio: 'fr', subFr }
  if (signals.has('vo')) return { audio: 'vo', subFr }
  return { audio: null, subFr }
}

function parseDetailed(name: string | null | undefined): Detailed {
  const s = name ?? ''
  const tokens = tokenize(s)
  const strong = new Set<Signal>()
  const weak = new Set<Signal>()
  const allCaps = s === s.toUpperCase()
  let seenYear = false
  tokens.forEach((t, i) => {
    const next = tokens[i + 1]
    // "VERSION FRANÇAISE" / "VERSION ORIGINALE", "DUAL AUDIO".
    if (t.upper === 'VERSION' && next) {
      if (/^FRAN[CÇ]AISE$/.test(next.upper)) strong.add('fr')
      else if (next.upper === 'ORIGINALE') strong.add('vo')
    }
    if (t.upper === 'DUAL' && next?.upper === 'AUDIO') strong.add('multi')
    const st = STRONG[t.upper]
    if (st) st.forEach((sig) => strong.add(sig))
    const wk = WEAK[t.upper]
    if (wk) {
      const before = charBefore(s, t.start)
      const after = charAfter(s, t.end)
      const bracketed =
        OPENERS.includes(before) && before !== '' && CLOSERS.includes(after) && after !== ''
      const prefix = i === 0 && after !== '' && '-|:].'.includes(after)
      const bracketOnly = WEAK_BRACKET_ONLY.has(t.upper)
      const afterYear = !bracketOnly && seenYear
      const lastCaps =
        !bracketOnly && i === tokens.length - 1 && i > 0 && t.text === t.upper && !allCaps
      if (bracketed || prefix || afterYear || lastCaps) weak.add(wk)
    }
    if (YEAR.test(t.text) && i > 0) seenYear = true
  })
  const strongTags = resolve(strong)
  if (strongTags.audio || strongTags.subFr) {
    // "SUBFRENCH" alone: French subtitles imply a non-French soundtrack.
    return { tags: { audio: strongTags.audio ?? 'vo', subFr: strongTags.subFr }, strength: 2 }
  }
  const weakTags = resolve(weak)
  if (weakTags.audio) return { tags: weakTags, strength: 1 }
  return { tags: { audio: null, subFr: false }, strength: 0 }
}

/** Language tags found in one title or category name. */
export function parseLanguageTags(name: string | null | undefined): LangTags {
  return parseDetailed(name).tags
}

/**
 * Tags of a catalogue item: an explicit tag in its name wins, then one in its
 * category ("FILMS VOSTFR"), then the provider's language prefix ("FR - …")
 * of the name, then of the category.
 */
export function languageTagsFor(
  name: string | null | undefined,
  categoryName: string | null | undefined
): LangTags {
  const n = parseDetailed(name)
  if (n.strength === 2) return n.tags
  const c = parseDetailed(categoryName)
  if (c.strength === 2) return c.tags
  if (n.strength === 1) return n.tags
  return c.tags
}

// ---------------------------------------------------------------------------
// Level 2: tracks read from the file
// ---------------------------------------------------------------------------

/** ISO 639-2 (B and T) / 639-1 / English names → ISO 639-1 when known. */
const LANG_ALIASES: Record<string, string> = {
  fre: 'fr',
  fra: 'fr',
  french: 'fr',
  francais: 'fr',
  français: 'fr',
  eng: 'en',
  english: 'en',
  ger: 'de',
  deu: 'de',
  german: 'de',
  spa: 'es',
  spanish: 'es',
  esp: 'es',
  ita: 'it',
  italian: 'it',
  por: 'pt',
  portuguese: 'pt',
  jpn: 'ja',
  japanese: 'ja',
  kor: 'ko',
  korean: 'ko',
  chi: 'zh',
  zho: 'zh',
  chinese: 'zh',
  cmn: 'zh',
  yue: 'zh',
  ara: 'ar',
  arabic: 'ar',
  rus: 'ru',
  russian: 'ru',
  dut: 'nl',
  nld: 'nl',
  dutch: 'nl',
  pol: 'pl',
  polish: 'pl',
  tur: 'tr',
  turkish: 'tr',
  swe: 'sv',
  swedish: 'sv',
  nor: 'no',
  nob: 'no',
  nno: 'no',
  nb: 'no',
  nn: 'no',
  norwegian: 'no',
  dan: 'da',
  danish: 'da',
  fin: 'fi',
  finnish: 'fi',
  gre: 'el',
  ell: 'el',
  greek: 'el',
  heb: 'he',
  hebrew: 'he',
  hin: 'hi',
  hindi: 'hi',
  tha: 'th',
  thai: 'th',
  vie: 'vi',
  vietnamese: 'vi',
  cze: 'cs',
  ces: 'cs',
  czech: 'cs',
  hun: 'hu',
  hungarian: 'hu',
  rum: 'ro',
  ron: 'ro',
  romanian: 'ro',
  ukr: 'uk',
  ukrainian: 'uk',
  ind: 'id',
  indonesian: 'id',
  may: 'ms',
  msa: 'ms',
  malay: 'ms',
  per: 'fa',
  fas: 'fa',
  persian: 'fa',
  ben: 'bn',
  tam: 'ta',
  tel: 'te',
  cat: 'ca',
  catalan: 'ca',
  baq: 'eu',
  eus: 'eu',
  basque: 'eu',
  glg: 'gl',
  bul: 'bg',
  hrv: 'hr',
  srp: 'sr',
  slv: 'sl',
  slo: 'sk',
  slk: 'sk',
  lit: 'lt',
  lav: 'lv',
  est: 'et',
  ice: 'is',
  isl: 'is',
  bre: 'br',
  cos: 'co',
  oci: 'oc',
  lat: 'la',
  alb: 'sq',
  sqi: 'sq',
  arm: 'hy',
  hye: 'hy',
  geo: 'ka',
  kat: 'ka',
  tgl: 'tl',
  fil: 'tl'
}

/** Codes that carry no language. */
const NO_LANG = new Set(['und', 'zxx', 'mis', 'mul', 'unknown', 'qaa', 'none', ''])

/** "fre" / "fra" / "fr-CA" / "French" → "fr"; "und" / garbage → null. */
export function normalizeLangCode(raw: string | null | undefined): string | null {
  if (raw == null) return null
  const base = raw.trim().toLowerCase().split(/[-_]/)[0] ?? ''
  if (NO_LANG.has(base)) return null
  const alias = LANG_ALIASES[base]
  if (alias) return alias
  return /^[a-z]{2,3}$/.test(base) ? base : null
}

const LANG_NAMES: Record<string, string> = {
  fr: 'Français',
  en: 'Anglais',
  de: 'Allemand',
  es: 'Espagnol',
  it: 'Italien',
  pt: 'Portugais',
  ja: 'Japonais',
  ko: 'Coréen',
  zh: 'Chinois',
  ar: 'Arabe',
  ru: 'Russe',
  nl: 'Néerlandais',
  pl: 'Polonais',
  tr: 'Turc',
  sv: 'Suédois',
  no: 'Norvégien',
  da: 'Danois',
  fi: 'Finnois',
  el: 'Grec',
  he: 'Hébreu',
  hi: 'Hindi',
  th: 'Thaï',
  vi: 'Vietnamien',
  cs: 'Tchèque',
  hu: 'Hongrois',
  ro: 'Roumain',
  uk: 'Ukrainien',
  id: 'Indonésien',
  ms: 'Malais',
  fa: 'Persan',
  bn: 'Bengali',
  ta: 'Tamoul',
  te: 'Télougou',
  ca: 'Catalan',
  eu: 'Basque',
  gl: 'Galicien',
  bg: 'Bulgare',
  hr: 'Croate',
  sr: 'Serbe',
  sl: 'Slovène',
  sk: 'Slovaque',
  lt: 'Lituanien',
  lv: 'Letton',
  et: 'Estonien',
  is: 'Islandais',
  br: 'Breton',
  co: 'Corse',
  oc: 'Occitan',
  la: 'Latin',
  sq: 'Albanais',
  hy: 'Arménien',
  ka: 'Géorgien',
  tl: 'Tagalog'
}

/** French display name of a normalised code ("fr" → "Français"). */
export function languageName(code: string | null | undefined): string {
  if (!code) return 'Langue inconnue'
  return LANG_NAMES[code] ?? code.toUpperCase()
}

/**
 * Effective language from the tracks. Each side is null when the file tells
 * nothing: no labelled audio track, or no subtitle track at all (subtitles
 * burnt into the picture are invisible to a probe, so the tag stays).
 */
export function languagesFromTracks(tracks: MediaTracks | null | undefined): {
  audio: AudioLang | null
  subFr: boolean | null
} {
  if (!tracks) return { audio: null, subFr: null }
  const langs = new Set(tracks.audio.map((t) => t.lang).filter((l): l is string => l != null))
  let audio: AudioLang | null = null
  if (langs.size > 0) {
    if (!langs.has('fr')) audio = 'vo'
    else audio = langs.size > 1 ? 'multi' : 'fr'
  }
  const subFr =
    tracks.subtitles.length === 0
      ? null
      : tracks.subtitles.some((t) => t.lang === 'fr' && !t.forced)
  return { audio, subFr }
}

/** Tags overridden by what the tracks tell (probe data takes precedence). */
export function effectiveLanguages(
  tags: LangTags,
  tracks: MediaTracks | null | undefined
): LangTags {
  const probe = languagesFromTracks(tracks)
  return { audio: probe.audio ?? tags.audio, subFr: probe.subFr ?? tags.subFr }
}

/** Does an item with these languages pass the filter? (Same rules as the SQL.) */
export function matchesLangFilter(langs: LangTags, filter: LangFilter | null | undefined): boolean {
  if (!filter) return true
  if (filter.subFr && !langs.subFr) return false
  const want = filter.audio ?? null
  if (!want) return true
  if (want === 'multi') return langs.audio === 'multi'
  return langs.audio === want || langs.audio === 'multi'
}

/** Audio values accepted by a filter value (SQL `IN (...)`). */
export function audioFilterValues(audio: AudioLang): AudioLang[] {
  return audio === 'multi' ? ['multi'] : [audio, 'multi']
}

/** Poster badge: "VF", "VOSTFR", "VO", "MULTI", or null (unknown: no badge). */
export function languageBadgeLabel(langs: LangTags): string | null {
  if (langs.audio === 'multi') return 'MULTI'
  if (langs.audio === 'fr') return 'VF'
  if (langs.audio === 'vo') return langs.subFr ? 'VOSTFR' : 'VO'
  return langs.subFr ? 'ST FR' : null
}

function trackNames(list: MediaTrack[], forcedLabel: boolean): string[] {
  const names: string[] = []
  for (const t of list) {
    const n = languageName(t.lang) + (forcedLabel && t.forced ? ' (forcés)' : '')
    if (!names.includes(n)) names.push(n)
  }
  return names
}

/** « Audio : Français, Anglais » / « Sous-titres : Français » parts. */
export function tracksSummary(tracks: MediaTracks): { audio: string; subtitles: string } {
  const audio = trackNames(tracks.audio, false)
  const subs = trackNames(tracks.subtitles, true)
  return {
    audio: audio.length > 0 ? audio.join(', ') : 'aucune piste',
    subtitles: subs.length > 0 ? subs.join(', ') : 'aucun'
  }
}
