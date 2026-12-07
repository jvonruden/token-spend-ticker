import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { BY_TEXT } from './register'
import { replyKey } from './reply-key'

/** Stands for the engine: a model request that takes `ms` and reports `tokens`. */
const engine = (on: On) => {
  const model = { now: 0, ms: 1000, tokens: 100, transcript: [] as string[], store: new Map<string, unknown>(), usd: 0, price: 0.1, refusals: 0,
    agents: [
      { id: 'a1', description: 'Summarize a', cost: { usd: 0 } },
      { id: 'b2', description: 'Summarize b', cost: { usd: 0 } },
    ] }
  on('agent.list', () => ({ value: model.agents }) as never)
  on('session.usage', () => ({ value: { cost: { usd: model.usd }, rateLimits: [] } }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('classic.PostToolUse', () => ({}) as never)
  on('classic.PostToolUseFailure', () => ({}) as never)
  const store = model.store
  on('store.set', (_, e) => {
    // Stands for a store over its 4 MiB: refuses the next `refusals` writes.
    if (model.refusals > 0) {
      model.refusals -= 1
      throw new Error('store over 4 MiB')
    }
    store.set(e.key, e.value)
    return { value: undefined } as never
  })
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  on('store.delete', (_, e) => {
    store.delete(e.key)
    return { value: undefined } as never
  })
  on('clock.now', () => ({ value: model.now }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  mock.session(on)
  // The transcript file: one line per stored row, as the app writes it.
  const transcript: string[] = []
  model.transcript = transcript
  on('session.info', () => ({ value: { transcriptPath: '/t.jsonl' } }) as never)
  on('fs.stat', () => ({ value: { size: transcript.join('\n').length } }) as never)
  on('fs.read', () => ({ value: transcript.join('\n') }) as never)
  on('clock.sleep', () => ({ value: undefined }) as never)
  on('turn.step', async function* (_, e) {
    yield { kind: 'text', index: 0, text: 'hi' }
    model.now += model.ms
    model.usd += model.price
    const agent = model.agents.find(one => one.id === e.agentId)
    if (agent !== undefined) agent.cost = { usd: agent.cost.usd + model.price }
    const usage = {
      input_tokens: 1,
      output_tokens: model.tokens,
      cache_read_input_tokens: 20,
      cache_creation_input_tokens: 3,
      model: e.model,
    }
    yield { kind: 'stop', stopReason: 'end_turn', usage }
    return { turnId: e.turnId, index: e.index, answer: 'hi', toolUses: [], stopReason: 'end_turn', usage }
  })
  return model
}

const step = async ($: Engine, turnId: string, index: number, agentId?: string, model = 'm') => {
  const stream = $.turn.step({ turnId, index, model, messageCount: 1, agentId })
  const kinds: string[] = []
  for await (const chunk of stream) kinds.push(chunk.kind)
  return kinds
}

const finish = ($: Engine, turnId: string, answer: string, agentId?: string) =>
  $.turn.complete({ answer, durationMs: 1, isAborted: false, turnId, reason: 'answer', agentId })

/** A reply block kept by the app: appended to the conversation and written to the transcript. */
const stored = ($: Engine, model: { transcript: string[] }, uuid: string, messageId: string, text: string) => {
  model.transcript.push(JSON.stringify({ uuid, message: { id: messageId, content: [{ type: 'text', text }] } }))
  return $.session.append({
    door: 'response',
    origin: { kind: 'model', model: 'm' },
    uuid,
    message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text }] },
  })
}

const drawn = async ($: Engine, requestId: string, text: string) => {
  const ui = await $.ui.mount({
    plugin: 'token-spend-ticker',
    component: 'AssistantMessage',
    requestId,
    surface: 'desktop',
    props: { text, isFirstOfReply: true },
  })
  // The elapsed time and amounts are cut off here, so these tests read the measured figures.
  const texts = (await ui.findAll({ type: 'Text' })).map(found => found.text.replace(/ /g, ' ').replace(/ · ⏱ [^·]*?(?= ·|$)/, '').replace(/ · ≈?\$(\d+\.\d{2}|\?)( \| ≈?\$(\d+\.\d{2}|\?))?/, ''))
  await ui.unmount()
  return texts
}

/** Every text drawn under a reply, amounts included. */
const priced = async ($: Engine, requestId: string, text: string) => {
  const ui = await $.ui.mount({
    plugin: 'token-spend-ticker',
    component: 'AssistantMessage',
    requestId,
    surface: 'desktop',
    props: { text, isFirstOfReply: true },
  })
  const texts = (await ui.findAll({ type: 'Text' })).map(found => found.text.replace(/ /g, ' '))
  await ui.unmount()
  return texts
}

const begin = ($: Engine, turnId: string) => $.turn.start({ text: 'go', turnId })

test('each row shows its own amount, and main shows the total', async ($, on) => {
  const model = engine(on)
  await begin($, 't1')
  model.price = 0.03
  await step($, 's1', 0, 'a1')
  // The subagent leaves the list before its turn ends, as it can in the app.
  model.agents.splice(0, 1)
  await finish($, 's1', 'report', 'a1')
  model.price = 0.1
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  const texts = await priced($, 'msg_1-t0', 'done')

  expect(texts).toContain('1 / 23 / 100 · 1.0 s · ⏱ 0.0 s · ≈$0.10 | ≈$0.13 · m')
  expect(texts).toContain('1 / 23 / 100 · 1.0 s · ≈$0.03 · m')
})

test('a reply whose start was missed shows no amount of its own', async ($, on) => {
  const model = engine(on)
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  expect(await priced($, 'msg_1-t0', 'done')).toContain('1 / 23 / 100 · 1.0 s · ⏱ 0.0 s · $? | ≈$0.10 · m')
})

test('a turn shows the rate over all its requests, tool time left out', async ($, on) => {
  const model = engine(on)
  await step($, 't1', 0)
  model.now += 60_000
  model.ms = 3000
  model.tokens = 500
  await step($, 't1', 1)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  const texts = await drawn($, 'msg_1-t0', 'done')

  expect(texts).toContain('150.0 tok/s')
  expect(texts).toContain('2 / 46 / 600 · 4.0 s · m')
})

test('identical replies keep their own figures, matched by message id', async ($, on) => {
  const model = engine(on)
  for (const [turnId, uuid, tokens] of [['t1', 'row-1', 100], ['t2', 'row-2', 300]] as const) {
    model.tokens = tokens
    await step($, turnId, 0)
    await stored($, model, uuid, `msg_${uuid}`, 'Done.')
    await finish($, turnId, 'Done.')
  }

  expect(await drawn($, 'msg_row-1-t0', 'Done.')).toContain('1 / 23 / 100 · 1.0 s · m')
  expect(await drawn($, 'msg_row-2-t0', 'Done.')).toContain('1 / 23 / 300 · 1.0 s · m')
})

test('a reply whose message id cannot be read is matched by text and says so', async ($, on) => {
  const model = engine(on)
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  model.transcript.length = 0
  await finish($, 't1', 'done')

  expect(await drawn($, 'unknown-id', 'done')).toContain(`1 / 23 / 100 · 1.0 s · m${BY_TEXT}`)
})

test('every piece of the response passes through', async ($, on) => {
  engine(on)

  expect(await step($, 't1', 0)).toEqual(['text', 'stop'])
})

test('a subagent turn draws no rows of its own', async ($, on) => {
  engine(on)
  await step($, 't1', 0, 'a1')
  await finish($, 't1', 'report', 'a1')

  expect(await drawn($, 'msg_1-t0', 'report')).not.toContain('Summarize a')
})

test('each finished subagent has its own row and is reported once', async ($, on) => {
  const model = engine(on)
  model.tokens = 1000
  model.ms = 5000
  await step($, 's1', 0, 'a1')
  model.tokens = 500
  model.ms = 10000
  await step($, 's2', 0, 'b2')
  await finish($, 's2', 'report', 'b2')
  await finish($, 's1', 'report', 'a1')
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'first')
  await finish($, 't1', 'first')
  await step($, 't2', 0)
  await stored($, model, 'row-2', 'msg_2', 'second')
  await finish($, 't2', 'second')

  const first = await drawn($, 'msg_1-t0', 'first')
  for (const value of ['Summarize a', '200.0 tok/s', '1 / 23 / 1,000 · 5.0 s · m', 'Summarize b', '50.0 tok/s', '1 / 23 / 500 · 10.0 s · m']) {
    expect(first).toContain(value)
  }
  expect(first.indexOf('Summarize b')).toBeLessThan(first.indexOf('Summarize a'))
  expect(await drawn($, 'msg_2-t0', 'second')).not.toContain('Summarize a')
})

test('one subagent finishes while another runs; the other is reported later', async ($, on) => {
  const model = engine(on)
  await step($, 's1', 0, 'a1')
  await step($, 's2', 0, 'b2')
  await finish($, 's1', 'report', 'a1')
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'one is back')
  await finish($, 't1', 'one is back')
  await finish($, 's2', 'report', 'b2')
  await step($, 't2', 0)
  await stored($, model, 'row-2', 'msg_2', 'both are back')
  await finish($, 't2', 'both are back')

  const first = await drawn($, 'msg_1-t0', 'one is back')
  expect(first).toContain('Summarize a')
  expect(first).toContain('still running')
  const second = await drawn($, 'msg_2-t0', 'both are back')
  expect(second).toContain('Summarize b')
  expect(second).not.toContain('Summarize a')
  expect(second).not.toContain('still running')
})

test('a subagent that is not listed is named by its id', async ($, on) => {
  const model = engine(on)
  await step($, 's1', 0, 'zz9876543')
  await finish($, 's1', 'report', 'zz9876543')
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  expect(await drawn($, 'msg_1-t0', 'done')).toContain('subagent zz9876')
})

test('a main turn with no text keeps finished subagents for the next reply', async ($, on) => {
  const model = engine(on)
  await step($, 's1', 0, 'a1')
  await finish($, 's1', 'report', 'a1')
  await finish($, 't1', '')
  await step($, 't2', 0)
  await stored($, model, 'row-2', 'msg_2', 'done')
  await finish($, 't2', 'done')

  expect(await drawn($, 'msg_2-t0', 'done')).toContain('Summarize a')
})

test('rows are kept in the mod store under the message id', async ($, on) => {
  const model = engine(on)
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  expect([...model.store.keys()].map(key => key.split(':')[0])).toEqual(['msg_1'])
})

test('a reply from an earlier process draws its kept rows', async ($, on) => {
  const model = engine(on)
  model.store.set(`msg_9:${replyKey('from before')}`, [{ label: 'main', rate: '70.0 tok/s', detail: '0 / 0 / 70 · 1.0 s' }])

  expect(await drawn($, 'msg_9-t0', 'from before')).toContain('70.0 tok/s')
})

test('each row ends with the model that served it, a subagent on its own', async ($, on) => {
  const model = engine(on)
  await step($, 's1', 0, 'a1', 'claude-haiku-5-5')
  await finish($, 's1', 'report', 'a1')
  await step($, 't1', 0, undefined, 'claude-opus-5-5')
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  const texts = await drawn($, 'msg_1-t0', 'done')

  expect(texts).toContain('1 / 23 / 100 · 1.0 s · opus-5-5')
  expect(texts).toContain('1 / 23 / 100 · 1.0 s · haiku-5-5')
})

test('rows matched only by text are not kept', async ($, on) => {
  const model = engine(on)
  await step($, 't1', 0)
  await finish($, 't1', 'done')

  expect(model.store.size).toBe(0)
})

let callNumber = 0
const used = ($: Engine, tool_name: string, duration_ms: number, agent_id?: string) =>
  $.classic.PostToolUse({ tool_name, tool_input: {}, tool_response: {}, tool_use_id: `call-${(callNumber += 1)}`, duration_ms, agent_id })

/** A tool call as the conversation records it: the model's tool_use block, then its result. */
const called = async ($: Engine, id: string, name: string, isError = false) => {
  await $.session.append({
    door: 'response',
    origin: { kind: 'model', model: 'm' },
    uuid: `use-${id}`,
    message: { type: 'assistant', role: 'assistant', content: [{ type: 'tool_use', id, name, input: {} }] },
  })
  await $.session.append({
    door: 'tool-result',
    origin: { kind: 'tool', tool: name },
    uuid: `result-${id}`,
    message: { type: 'user', role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok', is_error: isError }] },
  } as never)
}

test('the main tools get their own rows, and are shown once', async ($, on) => {
  const model = engine(on)
  await used($, 'Bash', 9100)
  await $.classic.PostToolUseFailure({ tool_name: 'Bash', tool_input: {}, tool_use_id: 'y', error: 'no', duration_ms: 3300 })
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'first')
  await finish($, 't1', 'first')
  await step($, 't2', 0)
  await stored($, model, 'row-2', 'msg_2', 'second')
  await finish($, 't2', 'second')

  const first = await drawn($, 'msg_1-t0', 'first')
  expect(first).toContain('\u21b3 Bash')
  expect(first).toContain('12.4 s')
  expect(first).toContain('2 calls \u00b7 longest 9.1 s \u00b7 1 failed')
  expect(await drawn($, 'msg_2-t0', 'second')).not.toContain('\u21b3 Bash')
})

test('a subagent tool time is on that subagent row, not the main rows', async ($, on) => {
  const model = engine(on)
  await step($, 's1', 0, 'a1')
  await used($, 'Read', 40, 'a1')
  await finish($, 's1', 'report', 'a1')
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  const texts = await drawn($, 'msg_1-t0', 'done')

  expect(texts).toContain('1 / 23 / 100 \u00b7 1.0 s \u00b7 tools 40 ms \u00b7 m')
  expect(texts).not.toContain('\u21b3 Read')
})

test('with no timing hooks, as under managed settings, calls are still listed and say why', async ($, on) => {
  const model = engine(on)
  await called($, 'u1', 'Bash')
  await called($, 'u2', 'Bash', true)
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  const texts = await drawn($, 'msg_1-t0', 'done')
  expect(texts).toContain('↳ Bash')
  expect(texts).toContain('no time')
  expect(texts).toContain('2 calls · 1 failed · org plan blocks timing')
})

test('a call seen in the conversation and timed by its hook is counted once', async ($, on) => {
  const model = engine(on)
  await called($, 'u1', 'Read')
  await $.classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: {}, tool_use_id: 'u1', duration_ms: 40 })
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  const texts = await drawn($, 'msg_1-t0', 'done')
  expect(texts).toContain('40 ms')
  expect(texts).toContain('1 call')
})

test('a full store drops old replies and still keeps the new one', async ($, on) => {
  const model = engine(on)
  for (const key of ['old-1', 'old-2', 'old-3', 'old-4']) model.store.set(key, [])
  model.refusals = 1
  await step($, 't1', 0)
  await stored($, model, 'row-1', 'msg_1', 'done')
  await finish($, 't1', 'done')

  expect(model.store.has('old-1')).toBe(false)
  expect([...model.store.keys()].some(key => key.startsWith('msg_1:'))).toBe(true)
})
