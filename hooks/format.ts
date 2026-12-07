import type { StatsRow } from '../types'
import type { Tokens, Totals } from './meter'

export type EndReason = 'answer' | 'aborted' | 'refusal' | 'error'

const ENDINGS: Record<EndReason, string | undefined> = {
  answer: undefined,
  aborted: 'turn interrupted',
  refusal: 'turn ended in refusal',
  error: 'turn ended in error',
}

const grouped = (count: number): string => String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** The three kinds of token, each billed on its own: input / cache / output, no words. */
export const tokenFigures = (tokens: Tokens): string =>
  [tokens.input, tokens.cache, tokens.output].map(grouped).join(' / ')

/** The rate and the notes for some totals: what was measured, and what was left out and why. */
const figures = (totals: Totals): { rate: string; notes: string[] } => {
  const measured = totals.requests - totals.excluded
  if (measured === 0) {
    return { rate: 'no rate', notes: [`unavailable: ${totals.reasons.join(', ') || 'no request was measured'}`] }
  }
  const seconds = totals.ms / 1000
  const notes = [`${tokenFigures(totals)}`, `${seconds.toFixed(1)} s`]
  if (totals.excluded > 0) {
    notes.push(`${totals.excluded} of ${totals.requests} requests excluded: ${totals.reasons.join(', ')}`)
  }
  return { rate: `${(totals.output / seconds).toFixed(1)} tok/s`, notes }
}

/** The row for one measured turn: the main conversation's, or one subagent run's. */
export const turnRow = (label: string, totals: Totals, end: EndReason): StatsRow => {
  const { rate, notes } = figures(totals)
  const ending = ENDINGS[end]
  if (ending !== undefined) notes.push(ending)
  return { label, rate, detail: notes.join(' · ') }
}

/** The row for a subagent run that has not finished when the reply ends. */
export const runningRow = (label: string): StatsRow => ({ label, rate: 'no rate', detail: 'still running' })

/** A model id as a person says it: `claude-opus-5-5` is `opus-5-5`, a dated id loses its date. */
export const shortModel = (id: string): string => id.replace(/^claude-/, '').replace(/-\d{8}(?=$|\[)/, '')

/** Adds the model or models that served the turn, in the order used, or `model ?` if none was reported. */
export const withModel = (row: StatsRow, totals: Totals): StatsRow => ({
  ...row,
  detail: `${row.detail} · ${totals.models.length === 0 ? 'model ?' : totals.models.map(shortModel).join(' + ')}`,
})

/**
 * A row's detail as drawn: only the ` · ` between figures can break a line, so a group
 * such as `41 / 612 / 3` or `≈$0.36 | ≈$0.36` always stays whole on one line.
 */
export const wrappable = (detail: string): string =>
  detail.split(' · ').map(part => part.replace(/ /g, ' ')).join(' · ')

/** The longest label drawn, in characters; a longer name is cut and ends in an ellipsis. */
export const LABEL_LIMIT = 20

/** A label as drawn: cut at the limit so one long name cannot push the figures to the right. */
export const clipLabel = (label: string): string =>
  label.length <= LABEL_LIMIT ? label : `${label.slice(0, LABEL_LIMIT - 1).trimEnd()}…`

/**
 * Proportional text takes less room than a character cell: in the desktop app a
 * footnote character averages about 7 px against a cell of about 8 px (measured
 * from a screenshot of the rows). Columns sized in whole cells there left wide gaps.
 */
const PROPORTIONAL_FIT = 0.88

/** Cells for a column holding `chars` characters, with a one- or two-cell gap after it. */
const cells = (chars: number, proportional: boolean): number =>
  proportional ? Math.ceil(chars * PROPORTIONAL_FIT) + 1 : chars + 2

/**
 * The label and rate columns, in cells: each as wide as its longest entry on these rows,
 * so the figures sit close to the name and the rate. `proportional` is for surfaces that
 * draw text in a proportional font (desktop, VS Code); the terminal is cell for cell.
 */
export const columnWidths = (
  rows: readonly StatsRow[],
  proportional: boolean,
): { label: number; rate: number } => ({
  label: cells(Math.max(4, ...rows.map(row => clipLabel(row.label).length)), proportional),
  rate: cells(Math.max(7, ...rows.map(row => row.rate.length)), proportional),
})
