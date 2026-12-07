import { read } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { StatsRow } from '../types'
import { createLedger, replyCost, withCost, withTotal } from './cost'
import type { CostReading } from './cost'
import { withElapsed } from './elapsed'
import { clipLabel, columnWidths, runningRow, turnRow, withModel, wrappable } from './format'
import { KEPT_REPLIES, makeRoom, shed } from './history'
import { measure, total, UNFINISHED } from './meter'
import type { Measurement } from './meter'
import { blockId, messageIdOfDrawn, messageIdOfRow } from './reply-id'
import { replyKey } from './reply-key'
import { NO_TIMING, noted, toolRows, withToolTime } from './tools'
import type { ToolRun } from './tools'

const LINE = { plugin: 'token-spend-ticker', key: 'line' } as const

/** The icon column, in cells; the label and rate columns are sized to their rows (`columnWidths`). */
const ICON_WIDTH = 3

/** Added when the reply's message id could not be read, so the row was matched by its text. */
export const BY_TEXT = ' · matched by text'

/** How much of the end of the transcript is read, and how often while the row is not there yet. */
const TAIL_BYTES = 1024 * 1024
const ATTEMPTS = 5
const PAUSE_MS = 100

const findMessageId = async ($: EngineInterface, uuid: string): Promise<string | undefined> => {
  try {
    const { transcriptPath } = await $.session.info()
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      if (attempt > 0) await $.clock.sleep(PAUSE_MS)
      const { size } = await $.fs.stat(transcriptPath)
      const offset = Math.max(0, size - TAIL_BYTES)
      const tail = await $.fs.read(transcriptPath, { offset, length: size - offset })
      const messageId = messageIdOfRow(tail, uuid)
      if (messageId !== undefined) return messageId
    }
  } catch (error) {
    $.ui.log(`token-spend-ticker: transcript not read: ${String(error)}`)
  }
  return undefined
}

/** A subagent's name: its task's few-word description, or part of its id if it is not listed. */
const nameOf = async ($: EngineInterface, agentId: string): Promise<string> => {
  try {
    const found = (await $.agent.list()).find(agent => agent.id === agentId)
    if (found !== undefined && found.description !== '') return found.description
  } catch (error) {
    $.ui.log(`token-spend-ticker: subagent name not read: ${String(error)}`)
  }
  return `subagent ${agentId.slice(0, 6)}`
}

/**
 * Keeps a reply's rows past this process. Only rows tied to a message id are kept.
 *
 * Old replies are dropped before the new one is written, so a full store never
 * refuses every later write. The store holds 4 MiB in all; if a write is still
 * refused, the oldest quarter goes and the write is tried once more.
 */
const keep = async ($: EngineInterface, id: string, rows: StatsRow[]): Promise<void> => {
  try {
    for (const old of makeRoom(await $.store.keys(), id, KEPT_REPLIES)) await $.store.delete(old)
    try {
      await $.store.set(id, rows)
    } catch (refused) {
      const dropped = shed(await $.store.keys(), id)
      $.ui.log(`token-spend-ticker: store refused a write (${String(refused)}); dropping the oldest ${dropped.length} replies`)
      for (const old of dropped) await $.store.delete(old)
      await $.store.set(id, rows)
    }
  } catch (error) {
    $.ui.log(`token-spend-ticker: rows not kept for later sessions: ${String(error)}`)
  }
}

/** Drawn replies looked up in the store and not found are remembered up to this many. */
const NOT_KEPT_LIMIT = 1000

/** The rows kept for a reply by an earlier process, if any. */
const kept = async ($: EngineInterface, id: string): Promise<StatsRow[] | undefined> => {
  try {
    return (await $.store.get(id)) as StatsRow[] | undefined
  } catch (error) {
    $.ui.log(`token-spend-ticker: kept rows not read: ${String(error)}`)
    return undefined
  }
}

/** Notes every listed agent's cost in the ledger and reads the session's total with it. */
const readCosts = async (
  $: EngineInterface,
  ledger: ReturnType<typeof createLedger>,
): Promise<CostReading | undefined> => {
  try {
    for (const agent of await $.agent.list()) {
      if (agent.cost !== undefined) ledger.note(agent.id, agent.cost.usd)
    }
    const session = (await $.session.usage()).cost?.usd
    return session === undefined ? undefined : { session, subagents: ledger.subagents() }
  } catch (error) {
    $.ui.log(`token-spend-ticker: cost not read: ${String(error)}`)
    return undefined
  }
}

export const register: Register = on => {
  const ledger = createLedger()
  /** The costs as they stood when each main turn began. */
  const starts = new Map<string, CostReading>()
  /** Drawn replies already looked up in the store and not found there. */
  const notKept = new Set<string>()
  const turns = new Map<string, Map<number, Measurement>>()
  /** Names of subagent runs under way, and rows of finished ones not yet shown under a reply. */
  const running = new Map<string, string>()
  let finished: StatsRow[] = []
  const runKey = (e: { turnId: string; agentId?: string }) => `${e.agentId ?? ''}/${e.turnId}`
  let replyId: string | undefined
  /** Tool calls not yet shown, by agent id; the main conversation's are under ''. */
  const toolRuns = new Map<string, ToolRun[]>()
  const noteTool = (agentId: string | undefined, run: ToolRun) =>
    toolRuns.set(agentId ?? '', noted(toolRuns.get(agentId ?? '') ?? [], run))
  /** Whether a classic tool hook has reported this session; under managed settings none does. */
  let timingSeen = false
  const untimedWhy = () => (timingSeen ? undefined : NO_TIMING)
  const takeTools = (agentId: string | undefined): ToolRun[] => {
    const runs = toolRuns.get(agentId ?? '') ?? []
    toolRuns.delete(agentId ?? '')
    return runs
  }

  // These report each tool's run time without permission prompts, and only listen.
  // Under managed settings Claude Code's guard does not run them; the calls are
  // still counted from the conversation (session.append below), without times.
  on('classic.PostToolUse', ($, e, next) => {
    timingSeen = true
    noteTool(e.agent_id, { id: e.tool_use_id, name: e.tool_name, ms: e.duration_ms, failed: false })
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.PostToolUseFailure', ($, e, next) => {
    timingSeen = true
    noteTool(e.agent_id, { id: e.tool_use_id, name: e.tool_name, ms: e.duration_ms, failed: true })
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      const reading = await readCosts($, ledger)
      if (reading !== undefined) starts.set(e.turnId, reading)
    }
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const key = runKey(e)
    if (e.agentId !== undefined && !running.has(key)) running.set(key, await nameOf($, e.agentId))
    const steps = turns.get(key) ?? new Map<number, Measurement>()
    turns.set(key, steps)
    steps.set(e.index, { ...UNFINISHED, model: e.model })

    const sentAt = await $.clock.now()
    const stream = next(e)
    for await (const chunk of stream) {
      if (chunk.kind === 'stop') {
        // The model that answered, else the one the request named (a fallback can differ from the session's).
        const measured = measure(chunk.usage, (await $.clock.now()) - sentAt)
        steps.set(e.index, { ...measured, model: chunk.usage?.model ?? e.model })
      }
      yield chunk
    }
    const result = await stream.result
    // A subagent can be gone from the list by the time its turn ends, so its cost is read now.
    if (e.agentId !== undefined) await readCosts($, ledger)
    return result
  })

  on('session.append', { door: ['response', 'tool-result'] }, ($, e, next) => {
    for (const block of e.message.content) {
      // Each call the model made, so it is listed even when no timing hook reports it.
      if (block.type === 'tool_use' && typeof block.id === 'string' && typeof block.name === 'string') {
        noteTool(e.agentId, { id: block.id, name: block.name, ms: undefined, failed: false })
      }
      if (block.type === 'tool_result' && typeof block.tool_use_id === 'string' && block.is_error === true) {
        const runs = toolRuns.get(e.agentId ?? '') ?? []
        const call = runs.find(run => run.id === block.tool_use_id)
        if (call !== undefined) noteTool(e.agentId, { ...call, failed: true })
      }
    }
    if (e.door === 'response' && e.agentId === undefined && e.message.content.some(block => block.type === 'text')) {
      replyId = e.uuid
    }
    return next(e)
    // This hook only notes ids and calls; if it fails, the row must still be kept.
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const key = runKey(e)
    const steps = turns.get(key) ?? new Map<number, Measurement>()
    turns.delete(key)
    if (e.agentId !== undefined) {
      const name = running.get(key) ?? (await nameOf($, e.agentId))
      running.delete(key)
      await readCosts($, ledger)
      const totals = total(steps)
      const own = withToolTime(turnRow(name, totals, e.reason), takeTools(e.agentId), untimedWhy())
      finished.push(withModel(withCost(own, ledger.takeRun(e.agentId)), totals))
      return next(e)
    }

    const uuid = replyId
    replyId = undefined
    const start = starts.get(e.turnId)
    starts.delete(e.turnId)

    // A turn with no text has nowhere to draw, so finished subagents wait for the next reply.
    if (e.answer.trim() !== '') {
      const end = await readCosts($, ledger)
      const totals = total(steps)
      const timed = withElapsed(turnRow('main', totals, e.reason), e.durationMs)
      const main = withModel(withTotal(withCost(timed, replyCost(start, end)), end?.session), totals)
      // A turn with no text keeps its tool calls for the next reply, as subagents are kept.
      const rows = [main, ...toolRows(takeTools(undefined), untimedWhy()), ...finished, ...[...running.values()].map(runningRow)]
      finished = []
      const textKey = replyKey(e.answer)
      const messageId = uuid === undefined ? undefined : await findMessageId($, uuid)
      const id = messageId === undefined ? textKey : blockId(messageId, textKey)
      await $.state.set({ ...LINE, id }, rows)
      if (messageId !== undefined) await keep($, id, rows)
    }
    return next(e)
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const reply = await next(e)
    const textKey = replyKey(e.props.text)
    const id = blockId(messageIdOfDrawn(e.requestId), textKey)
    let own = await read($, { ...LINE, id })
    if (own === undefined && !notKept.has(id)) {
      own = await kept($, id)
      if (own === undefined) {
        if (notKept.size >= NOT_KEPT_LIMIT) notKept.clear()
        notKept.add(id)
      }
    }
    const rows: StatsRow[] | undefined =
      own ??
      (await read($, { ...LINE, id: textKey }))?.map(row => ({
        ...row,
        detail: `${row.detail}${BY_TEXT}`,
      }))
    if (rows === undefined) return reply

    const { Box, Text } = $.ui.resolve(e)
    const width = columnWidths(rows, e.surface !== 'terminal')
    return (
      <Box flexDirection="column">
        {reply}
        {rows.map((row, index) => (
          <Box flexDirection="row">
            <Box width={ICON_WIDTH}>
              <Text size="footnote">{index === 0 ? '⚡' : ' '}</Text>
            </Box>
            <Box width={width.label}>
              <Text size="footnote" dimColor>{clipLabel(row.label)}</Text>
            </Box>
            <Box width={width.rate}>
              <Text size="footnote" weight="semibold" tabular>{row.rate}</Text>
            </Box>
            <Text size="footnote" dimColor tabular>{wrappable(row.detail)}</Text>
          </Box>
        ))}
      </Box>
    )
  })
}
