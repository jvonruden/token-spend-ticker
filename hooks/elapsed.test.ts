import { expect, test } from 'claude-code/testing'

import { waited, withElapsed } from './elapsed'

test('under a minute reads in seconds, over it in minutes and seconds', () => {
  expect(waited(17_900)).toBe('17.9 s')
  expect(waited(59_960)).toBe('1m 00s')
  expect(waited(125_000)).toBe('2m 05s')
})

test('the row gains the whole time with a stopwatch and no words', () => {
  const row = { label: 'main', rate: 'r', detail: '887 tok · 8.7 s' }

  expect(withElapsed(row, 17_900).detail).toBe('887 tok · 8.7 s · ⏱ 17.9 s')
})
