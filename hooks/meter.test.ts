import { expect, test } from 'claude-code/testing'

import { clipLabel, columnWidths, runningRow, shortModel, turnRow, withModel, wrappable } from './format'
import { measure, total, UNFINISHED } from './meter'
import type { Totals } from './meter'
import type { EndReason } from './format'

const rowsFor = (totals: Totals, end: EndReason) => [turnRow('main', totals, end)]

const usage = (output_tokens: number, input_tokens = 0, cache_read_input_tokens = 0, cache_creation_input_tokens = 0) => ({
  input_tokens,
  output_tokens,
  cache_read_input_tokens,
  cache_creation_input_tokens,
})

test('the rate is the ratio of the sums over the requests', () => {
  const totals = total(new Map([[0, measure(usage(100), 1000)], [1, measure(usage(1148), 19000)]]))

  expect(rowsFor(totals, 'answer')).toEqual([
    { label: 'main', rate: '62.4 tok/s', detail: '0 / 0 / 1,248 · 20.0 s' },
  ])
})

test('a request without usage is excluded from both sums and named', () => {
  const totals = total(new Map([[0, measure(usage(50), 500)], [1, measure(null, 9000)]]))

  expect(rowsFor(totals, 'answer')[0]?.detail).toBe(
    '0 / 0 / 50 · 0.5 s · 1 of 2 requests excluded: no usage reported',
  )
})

test('an unfinished request in an interrupted turn says so', () => {
  const row = rowsFor(total(new Map([[0, UNFINISHED]])), 'aborted')[0]

  expect(row?.rate).toBe('no rate')
  expect(row?.detail).toBe('unavailable: response did not finish · turn interrupted')
})

test('requests that were never seen count as excluded', () => {
  const row = rowsFor(total(new Map([[2, measure(usage(30), 1000)]])), 'error')[0]

  expect(row?.detail).toBe(
    '0 / 0 / 30 · 1.0 s · 2 of 3 requests excluded: measurement started mid-turn · turn ended in error',
  )
})

test('a turn with no recorded request has no rate', () => {
  expect(rowsFor(total(new Map()), 'answer')[0]?.detail).toBe('unavailable: no request was measured')
})

test('a request with no elapsed time is excluded', () => {
  expect(measure(usage(5), 0)).toEqual({ reason: 'no response time' })
})

test('a subagent run gets its own row under its name', () => {
  const totals = total(new Map([[0, measure(usage(500), 10000)]]))

  expect(turnRow('Summarize b', totals, 'aborted')).toEqual({
    label: 'Summarize b',
    rate: '50.0 tok/s',
    detail: '0 / 0 / 500 · 10.0 s · turn interrupted',
  })
})

test('a running subagent has a row without a rate', () => {
  expect(runningRow('Summarize a')).toEqual({ label: 'Summarize a', rate: 'no rate', detail: 'still running' })
})

test('the label and rate columns fit their longest entries, tighter in proportional text', () => {
  const main = { label: 'main', rate: '151.5 tok/s', detail: '' }
  const long = { label: 'x'.repeat(80), rate: 'no rate', detail: '' }
  // In the terminal a character is a cell: the longest entry plus a two-cell gap.
  expect(columnWidths([main], false)).toEqual({ label: 6, rate: 13 })
  expect(columnWidths([main, long], false)).toEqual({ label: 22, rate: 13 })
  // In the desktop app text is narrower than a cell, so the columns are too.
  expect(columnWidths([main], true)).toEqual({ label: 5, rate: 11 })
  expect(columnWidths([main, long], true)).toEqual({ label: 19, rate: 11 })
})

test('the models are listed in the order first used, each once', () => {
  const totals = total(
    new Map([
      [0, { ...measure(usage(10), 100), model: 'claude-opus-5-5' }],
      [1, { ...measure(usage(10), 100), model: 'claude-sonnet-5-5' }],
      [2, { ...measure(usage(10), 100), model: 'claude-opus-5-5' }],
    ]),
  )

  expect(totals.models).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5'])
})

test('an excluded request still names its model', () => {
  expect(total(new Map([[0, { ...UNFINISHED, model: 'claude-haiku-5-5' }]])).models).toEqual(['claude-haiku-5-5'])
})

test('model ids are shortened, and unknown ones are shown as they are', () => {
  expect(shortModel('claude-opus-5-5')).toBe('opus-5-5')
  expect(shortModel('claude-haiku-4-5-20251001')).toBe('haiku-4-5')
  expect(shortModel('claude-opus-5-5[1m]')).toBe('opus-5-5[1m]')
  expect(shortModel('some-other-model')).toBe('some-other-model')
})

test('the model goes last on the row; two models are both named, none says so', () => {
  const row = { label: 'main', rate: 'r', detail: '1 / 2 / 887 · 8.7 s · $0.19' }
  const two = total(
    new Map([
      [0, { ...measure(usage(10), 100), model: 'claude-opus-5-5' }],
      [1, { ...measure(usage(10), 100), model: 'claude-sonnet-5-5' }],
    ]),
  )

  expect(withModel(row, two).detail).toBe('1 / 2 / 887 · 8.7 s · $0.19 · opus-5-5 + sonnet-5-5')
  expect(withModel(row, total(new Map([[0, measure(usage(10), 100)]]))).detail).toBe('1 / 2 / 887 · 8.7 s · $0.19 · model ?')
})

test('a long name is cut at 20 characters with an ellipsis, a short one is untouched', () => {
  expect(clipLabel('Read CLAUDE.md and missing.txt')).toBe('Read CLAUDE.md and…')
  expect(clipLabel('Summarize every file in the folder')).toBe('Summarize every fil…')
  expect(clipLabel('↳ PowerShell')).toBe('↳ PowerShell')
  expect(clipLabel('x'.repeat(20))).toBe('x'.repeat(20))
})


test('input, cache and output are summed separately over the requests; cache is reads plus writes', () => {
  const totals = total(
    new Map([
      [0, measure(usage(100, 41203, 600000, 12000), 1000)],
      [1, measure(usage(74, 5, 612440, 0), 1000)],
    ]),
  )

  expect(rowsFor(totals, 'answer')[0]).toEqual({
    label: 'main',
    rate: '87.0 tok/s',
    detail: '41,208 / 1,224,440 / 174 · 2.0 s',
  })
})

test('only the separators between figures can break a line', () => {
  expect(wrappable('1 / 2 / 3 · 8.7 s · ⏱ 17.9 s · ≈$0.19 | ≈$0.36 · opus-5-5')).toBe(
    '1 / 2 / 3 · 8.7 s · ⏱ 17.9 s · ≈$0.19 | ≈$0.36 · opus-5-5',
  )
})
