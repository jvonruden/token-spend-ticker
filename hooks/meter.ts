/** One model request: either measured, or the reason it cannot be; with the model that served it. */
export type Measurement = ({ tokens: number; ms: number } | { reason: string }) & { model?: string }

export type Totals = {
  tokens: number
  ms: number
  requests: number
  excluded: number
  reasons: string[]
  /** The models that served the requests, in the order first used. */
  models: string[]
}

export const UNFINISHED: Measurement = { reason: 'response did not finish' }
const MISSED: Measurement = { reason: 'measurement started mid-turn' }

/** A finished request: the tokens the API reported and the time since it was sent. */
export const measure = (usage: { output_tokens: number } | null, ms: number): Measurement => {
  if (usage === null) return { reason: 'no usage reported' }
  if (ms <= 0) return { reason: 'no response time' }
  return { tokens: usage.output_tokens, ms }
}

/** Sums a turn's requests by step index; an index never seen counts as excluded. */
export const total = (steps: ReadonlyMap<number, Measurement>): Totals => {
  const requests = steps.size === 0 ? 0 : Math.max(...steps.keys()) + 1
  const totals: Totals = { tokens: 0, ms: 0, requests, excluded: 0, reasons: [], models: [] }
  for (let index = 0; index < requests; index += 1) {
    const step = steps.get(index) ?? MISSED
    if ('reason' in step) {
      totals.excluded += 1
      if (!totals.reasons.includes(step.reason)) totals.reasons.push(step.reason)
    } else {
      totals.tokens += step.tokens
      totals.ms += step.ms
    }
    if (step.model !== undefined && step.model !== '' && !totals.models.includes(step.model)) {
      totals.models.push(step.model)
    }
  }
  return totals
}
