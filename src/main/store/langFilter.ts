/**
 * SQL side of the Langue / Sous-titres filter (same rules as
 * matchesLangFilter in @shared/languages): « VF » and « VO » also take MULTI,
 * « Multi » only MULTI; items with no tag only show under « Toutes ».
 */
import { audioFilterValues, type LangFilter } from '@shared/languages'

export interface SqlClause {
  /** Conditions joined with AND, '' when the filter keeps everything. */
  sql: string
  params: string[]
}

/** `audioExpr` / `subExpr`: SQL expressions of the effective audio and subFr of a row. */
export function langClause(
  filter: LangFilter | null | undefined,
  audioExpr: string,
  subExpr: string
): SqlClause {
  const parts: string[] = []
  const params: string[] = []
  if (filter?.audio) {
    const values = audioFilterValues(filter.audio)
    parts.push(`${audioExpr} IN (${values.map(() => '?').join(', ')})`)
    params.push(...values)
  }
  if (filter?.subFr) parts.push(`${subExpr} = 1`)
  return { sql: parts.join(' AND '), params }
}
