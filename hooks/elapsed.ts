import type { StatsRow } from '../types'

/** A wait as a person reads it: `17.9 s`, or `2m 05s` past a minute. */
export const waited = (ms: number): string => {
  const tenths = Math.round(ms / 100)
  if (tenths < 600) return `${(tenths / 10).toFixed(1)} s`
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`
}

/** Adds the whole turn's wall-clock time, marked by a stopwatch. */
export const withElapsed = (row: StatsRow, ms: number): StatsRow => ({
  ...row,
  detail: `${row.detail} · ⏱ ${waited(ms)}`,
})
