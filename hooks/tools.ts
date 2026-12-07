import type { StatsRow } from '../types'

/**
 * One tool call that ran: its run time, without permission prompts, if it was reported.
 * `id` is the call's tool_use id, which ties the call seen in the conversation to its timing.
 */
export type ToolRun = { id?: string; name: string; ms: number | undefined; failed: boolean }

/**
 * Shown in place of times when no timing hook has run this session. On a Team or
 * Enterprise login Claude Code withholds `classic.*` hooks from a person's own mods, and
 * those hooks are the only source of tool run time. Kept short: it sits on a stats row.
 */
export const NO_TIMING = 'org plan blocks timing'

/** Adds a call or fills in the one already noted under its id. */
export const noted = (runs: readonly ToolRun[], run: ToolRun): ToolRun[] => {
  const at = run.id === undefined ? -1 : runs.findIndex(one => one.id === run.id)
  if (at === -1) return [...runs, run]
  const before = runs[at]!
  const merged: ToolRun = {
    id: run.id,
    name: run.name || before.name,
    ms: run.ms ?? before.ms,
    failed: run.failed || before.failed,
  }
  return runs.map((one, index) => (index === at ? merged : one))
}

export const duration = (ms: number): string =>
  ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`

/** An MCP tool's own name, without the server part in front of it. */
export const toolName = (name: string): string =>
  name.startsWith('mcp__') ? name.split('__').slice(2).join('__') || name : name

const sum = (runs: readonly ToolRun[]): number => runs.reduce((total, run) => total + (run.ms ?? 0), 0)

const calls = (count: number): string => `${count} ${count === 1 ? 'call' : 'calls'}`

const row = (name: string, runs: readonly ToolRun[], why: string | undefined): StatsRow => {
  const times = runs.flatMap(run => (run.ms === undefined ? [] : [run.ms]))
  const notes = [calls(runs.length)]
  if (times.length > 1) notes.push(`longest ${duration(Math.max(...times))}`)
  const failed = runs.filter(run => run.failed).length
  if (failed > 0) notes.push(`${failed} failed`)
  const untimed = runs.length - times.length
  if (untimed > 0) notes.push(why ?? `${untimed} not timed`)

  return {
    label: `↳ ${toolName(name)}`,
    rate: times.length === 0 ? 'no time' : duration(sum(runs)),
    detail: notes.join(' · '),
  }
}

/** One row for each tool used, in the order first used; `why` says why calls have no time. */
export const toolRows = (runs: readonly ToolRun[], why?: string): StatsRow[] =>
  [...new Set(runs.map(run => run.name))].map(name => row(name, runs.filter(run => run.name === name), why))

/** A subagent's tool time, added to its row after its own figures; the row is unchanged if it used none. */
export const withToolTime = (own: StatsRow, runs: readonly ToolRun[], why?: string): StatsRow => {
  if (runs.length === 0) return own
  const untimed = runs.filter(run => run.ms === undefined).length
  if (why !== undefined && untimed === runs.length) return { ...own, detail: `${own.detail} · tools: ${why}` }
  const missing = untimed > 0 ? ` (${untimed} not timed)` : ''
  return { ...own, detail: `${own.detail} · tools ${duration(sum(runs))}${missing}` }
}
