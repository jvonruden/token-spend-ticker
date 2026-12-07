import type { StatsRow } from '../types'

/**
 * Dollars and cents, rounded up to the next cent, marked `≈` as Claude Code's own estimate
 * (list price, or an admin's `modelPricing`; on a subscription no charge at all); `$?` when
 * there is no figure.
 */
export const cents = (usd: number | undefined): string =>
  usd === undefined ? '$?' : `≈$${(Math.ceil(usd * 100 - 1e-9) / 100).toFixed(2)}`

export const withCost = (row: StatsRow, usd: number | undefined): StatsRow => ({
  ...row,
  detail: `${row.detail} · ${cents(usd)}`,
})

export const withTotal = (row: StatsRow, usd: number | undefined): StatsRow => ({
  ...row,
  detail: `${row.detail} · total ${cents(usd)}`,
})

/** The session's total and the subagents' part of it, read at one moment. */
export type CostReading = { session: number; subagents: number }

/** A reply's own cost: what the session gained over the turn, less what subagents gained. */
export const replyCost = (start: CostReading | undefined, end: CostReading | undefined): number | undefined => {
  if (start === undefined || end === undefined) return undefined
  const usd = end.session - start.session - (end.subagents - start.subagents)
  // Below zero means the totals were reset in between; rounding noise is not.
  return usd < -1e-6 ? undefined : Math.max(0, usd)
}

/** Remembers each subagent's latest total, since it can leave the list before its turn ends. */
export const createLedger = () => {
  const latest = new Map<string, number>()
  const reported = new Map<string, number>()

  return {
    note: (agentId: string, usd: number): void => void latest.set(agentId, usd),
    subagents: (): number => [...latest.values()].reduce((sum, usd) => sum + usd, 0),
    /** What one agent has cost since it was last reported. */
    takeRun: (agentId: string): number | undefined => {
      const now = latest.get(agentId)
      if (now === undefined) return undefined
      const before = reported.get(agentId) ?? 0
      reported.set(agentId, now)
      return now >= before ? now - before : now
    },
  }
}
