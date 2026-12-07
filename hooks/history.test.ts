import { expect, test } from 'claude-code/testing'

import { excess, makeRoom, shed } from './history'

test('the oldest keys past the limit are dropped', () => {
  expect(excess(['a', 'b', 'c'], 2)).toEqual(['a'])
  expect(excess(['a', 'b'], 2)).toEqual([])
})

test('room is made before a write, never counting the key being written', () => {
  expect(makeRoom(['a', 'b', 'c'], 'd', 3)).toEqual(['a'])
  expect(makeRoom(['a', 'b', 'c'], 'b', 3)).toEqual([])
})

test('a refused write sheds the oldest quarter, at least one key', () => {
  expect(shed(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 'x')).toEqual(['a', 'b'])
  expect(shed(['a', 'b'], 'x')).toEqual(['a'])
  expect(shed(['x'], 'x')).toEqual([])
})
