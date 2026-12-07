import { expect, test } from 'claude-code/testing'

import { cents, createLedger, replyCost, withCost, withTotal } from './cost'

test('amounts are shown in cents, rounded up', () => {
  expect(cents(0.081)).toBe('≈$0.09')
  expect(cents(0.0001)).toBe('≈$0.01')
  expect(cents(1.4101)).toBe('≈$1.42')
  expect(cents(0.07)).toBe('≈$0.07')
  expect(cents(0)).toBe('≈$0.00')
  expect(cents(undefined)).toBe('$?')
})

test('a row ends with its amount and the total', () => {
  const row = { label: 'main', rate: 'r', detail: 'd' }

  expect(withTotal(withCost(row, 0.0974), 1.2).detail).toBe('d · ≈$0.10 · total ≈$1.20')
})

test('a reply costs the session gain less the subagents gain', () => {
  expect(cents(replyCost({ session: 1, subagents: 0.2 }, { session: 1.5, subagents: 0.5 }))).toBe('≈$0.20')
})

test('a reset or missing reading gives no reply cost', () => {
  expect(replyCost({ session: 2, subagents: 0 }, { session: 0.1, subagents: 0 })).toBeUndefined()
  expect(replyCost(undefined, { session: 1, subagents: 0 })).toBeUndefined()
})

test('a resumed subagent is charged only for the new run', () => {
  const ledger = createLedger()
  ledger.note('a1', 0.05)
  expect(ledger.takeRun('a1')).toBe(0.05)
  ledger.note('a1', 0.08)

  expect(cents(ledger.takeRun('a1'))).toBe('≈$0.03')
  expect(ledger.takeRun('unknown')).toBeUndefined()
})
