import { expect, test } from 'claude-code/testing'

import { duration, NO_TIMING, noted, toolName, toolRows, withToolTime } from './tools'

const run = (name: string, ms: number | undefined, failed = false) => ({ name, ms, failed })

test('short times are milliseconds and longer ones seconds', () => {
  expect(duration(45)).toBe('45 ms')
  expect(duration(12_440)).toBe('12.4 s')
})

test('each tool has one row with its total, count and longest call', () => {
  expect(toolRows([run('Bash', 9100), run('Read', 40), run('Bash', 3300, true)])).toEqual([
    { label: '↳ Bash', rate: '12.4 s', detail: '2 calls · longest 9.1 s · 1 failed' },
    { label: '↳ Read', rate: '40 ms', detail: '1 call' },
  ])
})

test('a call without a reported time is named, not dropped', () => {
  expect(toolRows([run('Bash', undefined)])[0]).toEqual({ label: '↳ Bash', rate: 'no time', detail: '1 call · 1 not timed' })
})

test('an MCP tool is shown by its own name', () => {
  expect(toolName('mcp__abc-123__slack_read_channel')).toBe('slack_read_channel')
  expect(toolName('Read')).toBe('Read')
})

test('a subagent row gains its tool time only if it used tools', () => {
  const own = { label: 'a', rate: 'r', detail: 'd' }

  expect(withToolTime(own, [run('Read', 40), run('Read', 60)]).detail).toBe('d · tools 100 ms')
  expect(withToolTime(own, [])).toEqual(own)
})

test('a call seen in the conversation is filled in by its timing, not counted twice', () => {
  const seen = noted([], { id: 't1', name: 'Bash', ms: undefined, failed: false })
  const timed = noted(seen, { id: 't1', name: 'Bash', ms: 250, failed: false })

  expect(timed).toEqual([{ id: 't1', name: 'Bash', ms: 250, failed: false }])
  expect(noted(timed, { id: 't2', name: 'Read', ms: 5, failed: false })).toHaveLength(2)
})

test('calls without times say why when the reason is known', () => {
  expect(toolRows([run('Bash', undefined)], NO_TIMING)[0]?.detail).toBe('1 call · org plan blocks timing')
  expect(withToolTime({ label: 'a', rate: 'r', detail: 'd' }, [run('Read', undefined)], NO_TIMING).detail).toBe(
    'd · tools: org plan blocks timing',
  )
})
