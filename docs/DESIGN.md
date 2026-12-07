# Token Spend Ticker: design

How the plugin measures, what it draws, and what it rests on. The README covers installing and reading the rows; this covers why they say what they say.

| | |
|---|---|
| Plugin name | `token-spend-ticker` (plugin names starting with `claude-` are reserved) |
| Target | Claude desktop app, Code tab; also draws in the terminal and VS Code |
| Built against | Claude Code 2.1.335, whose mod interface is early access |

## 1. What it shows
Claude Code does not show how fast a reply was generated, what that reply alone cost, how long each tool ran, or which model each subagent used. The plugin draws those under every reply:

    ⚡ main                101.6 tok/s   41 / 612,440 / 887 · 8.7 s · ⏱ 17.9 s · ≈$0.19 | ≈$0.19 · opus-5-5
       ↳ PowerShell        5.7 s         1 call
       Summarize b.txt     103.6 tok/s   9 / 5,120 / 163 · 1.6 s · tools 7 ms · ≈$0.12 · haiku-5-5
       Summarize runner    no rate       still running

It shows nothing Claude Code already shows, such as the plan's 5-hour and weekly usage.

## 2. Measurement definitions

| Term | Definition |
|---|---|
| Turn | One run of the main conversation, whether started by a message or a wake-up |
| Model request | One `turn.step`; a turn that uses tools has several |
| Input tokens | `usage.input_tokens`, the new input not served from the cache, summed over measured requests |
| Cache tokens | `usage.cache_read_input_tokens` + `usage.cache_creation_input_tokens`, summed over measured requests; both are billed, at different rates |
| Output tokens | `usage.output_tokens` as the API reports it, thinking included, summed over measured requests |
| Response time | Per request, from the request being sent to its stop chunk, so the initial wait and thinking are included; summed over the turn |
| Tokens per second | Output tokens / response time (the ratio of the sums) |
| Elapsed time (`⏱`) | The whole turn's wall-clock time as `turn.complete` reports it: model, tools and the gaps between them |
| Tool time | `duration_ms` from `PostToolUse` and `PostToolUseFailure`; excludes permission prompts and hooks |
| Model | `usage.model` reported at the end of each request, else the model the request named |
| Reply amount | Change in the session's cost over the turn, less the change in subagent costs over the same turn |
| Subagent amount | The subagent's cost, read after each of its requests; the last reading counts |
| Session total | The session's cost as Claude Code reports it |

A request is **measured** only if it has usage and a response time above zero. Otherwise it is left out of both sums, and the row says how many were left out and why.

Every amount is Claude Code's own estimate, computed on the machine at API list price, or at the rates an admin sets in managed settings (`modelPricing`). On Pro, Max, Ultra, Team and Enterprise seats, usage inside the plan is not billed in dollars, so there it is no charge at all. The rows mark every amount `≈`, as the mod interface's description of the cost figure asks.

## 3. Display rules

| Case | Display |
|---|---|
| Main requests measured | `main` row: rate, `input / cache / output` tokens, response time, `⏱` elapsed, reply amount `|` session total, model |
| Tool used | `↳ Name` row: total time, calls, longest (if several), failed, not timed |
| No timing hooks ran this session | Tool rows show `no time` and end `org plan blocks timing` |
| Subagent finished | Its own row, named by its task (else `subagent` and part of its id): rate, `input / cache / output` tokens, time, `tools` time if any, amount, model |
| Subagent still running when the reply ends | Its own row: `still running` |
| Some requests excluded | The row says how many and why |
| None measured | `no rate` and why |
| Amount cannot be read | `$?` |
| No model reported | `model ?`; two models in one turn are named in order, `a + b` |
| Interrupted, refused or failed turn with reply text | The rows, marked with how it ended |
| Reply matched only by its text | The row ends `matched by text` |
| Turn with no reply text | Nothing to draw under; its tool calls and finished subagents wait for the next reply |

- Model ids are shortened: `claude-opus-5-5` is `opus-5-5`, a trailing date is dropped, other ids are shown as they are.
- Labels are cut at 20 characters with `…`; the stored row keeps the full name.
- The label and rate columns fit their longest entry on the rows. In the terminal a character is a cell, plus a two-cell gap. In the desktop app and VS Code, text is proportional and narrower (about 7 px a character against about 8 px a cell), so the columns are 0.88 of that, rounded up, plus one.
- Small text, a semibold rate and dimmed figures.
- The detail wraps only at ` · `: spaces inside a figure group are drawn as no-break spaces, so `a / b / c` and `≈$x | ≈$y` stay whole. The stored rows keep ordinary spaces.

## 4. How it works
1. `turn.step`: pass every chunk through unchanged; record timing, usage and model per request, per turn and per agent. For a subagent, read its cost after each request.
2. `classic.PostToolUse` and `PostToolUseFailure`: note each tool call's time. They only listen.
3. `session.append` at the `response` and `tool-result` doors: note each tool call and failure from the conversation, so calls are listed even where no timing hook runs; note the id of the reply's last text row. `turn.start` (main): note the costs at the start.
4. `turn.complete` (main): read that row's API message id from the session transcript, build the rows, and store them in session state under the message id (or a key made from the reply text if the id cannot be read). Rows tied to a message id are also kept in the mod's own store.
5. `turn.complete` (subagent): make its row and hold it for the next main reply.
6. `ui.render` on `AssistantMessage`: draw the reply as the app would, then the rows under it.

## 5. Files

| File | Responsibility |
|---|---|
| `.claude-plugin/plugin.json`, `marketplace.json` | Manifest; makes the folder installable |
| `types/index.d.ts` | Session state contract |
| `hooks/hooks.json` | Names the hooks module |
| `hooks/register.tsx` | Wires the hooks and draws the rows |
| `hooks/meter.ts` | Pure: measurements to totals (input, cache, output), with models |
| `hooks/format.ts` | Pure: totals to rows; token figures, line breaking, model names, label cutting, column widths |
| `hooks/cost.ts` | Pure: amounts, a reply's amount, each subagent's latest figure |
| `hooks/tools.ts` | Pure: tool calls to rows and to a subagent's tool time |
| `hooks/elapsed.ts` | Pure: the elapsed time and its `⏱` |
| `hooks/reply-key.ts` | Pure: a short key made from a reply's text |
| `hooks/reply-id.ts` | Pure: the message id of a stored row and of a drawn block |
| `hooks/history.ts` | Pure: which kept replies to drop |

## 6. Decisions

| Decision | Reason |
|---|---|
| Rows drawn under the reply by a render hook | Text returned from `turn.complete` lands in a collapsed notice in the desktop app |
| Rate timed from request sent, not from first content | Timing from first content is badly wrong on short responses (section 7) |
| Each subagent on its own row | Combining runs that overlap blends their rates |
| Rows kept in the plugin's own store, newest 1,000 replies | Session state does not survive a restart; keeping rows with the transcript would put them in the conversation |
| Tool time from `PostToolUse`, not `tool.call` or `tool.run` | The mod interface says hooking those changes how some tools run |
| Tool calls also read from the conversation | On Team and Enterprise logins, Claude Code withholds `classic.*` hooks from plugins a person installs themselves |
| Amounts marked `≈`, no wording | An estimate, not a bill; one character keeps the row short |
| Three exact token figures, no words, `|` between reply amount and total | Output alone looked wrong beside an amount that is mostly input and cache (a 12-request reply: 3,174 output tokens, ≈$0.36). Billing rates differ, so the kinds are shown, not summed; the row stays short without labels, and the README gives the order |
| The plugin never changes the model's request or response | A display tool must not affect the work |
| No network, no processes, no dependencies | Anyone can read what it touches |

## 7. What the design rests on
Measured on Claude Code 2.1.335, 2026-12-05, in headless runs on `claude-sonnet-5-5` and `claude-opus-5-5`, with two throwaway measuring mods that are not part of this repository: one recorded when each piece of a response arrived and the usage reported, the other the session's and each subagent's cost at every turn boundary.

**How responses stream** (six requests from five runs):

| Run | Output tokens (thinking) | From request sent | From first content |
|---|---|---|---|
| Puzzle, sonnet, high | 398 (178) | 133.5 tok/s | 188.8 tok/s |
| Heavy reasoning, sonnet, high | 821 (663) | 125.5 tok/s | 146.2 tok/s |
| Heavy reasoning, opus, high | 1,046 (882) | 112.8 tok/s | 123.0 tok/s |
| Long text, sonnet, low | 975 (0) | 119.5 tok/s | 129.2 tok/s |
| Tool call, request 1 | 99 (0) | 101.5 tok/s | 212.0 tok/s |
| Tool call, request 2 | 78 (0) | 88.6 tok/s | 4875.0 tok/s |

- Thinking reaches a mod while it happens, and thinking tokens are part of `output_tokens`.
- Timing from the first content piece fails on short responses: request 2 delivered all its text within 12 ms.
- Timing from the request being sent gave 89 to 134 tok/s in every case. It includes the initial wait (first content at about 0.5 to 0.9 s), so it reads lower.

**How costs add up** (four runs):
- The session total a mod reads matched each run's reported total, and was current when the main turn ended.
- A subagent can leave `$.agent.list()` before its `turn.complete`, so its cost is read after each of its requests. Read that way, main plus subagents added up to each run's total exactly, also with a background subagent overlapping a reply.
- Rates matched Claude Code's own figures for `claude-sonnet-5-5`, per million tokens: input $2, output $10, cache read $0.10, cache write $2.50 (5 minutes) or $4 (1 hour).

## 8. Tests

| Level | Covers |
|---|---|
| Unit | Sums, ratio, models, rounding, amounts, tool rows, time formats, label cutting, column widths, kept-history pruning, id matching |
| Plugin tests (`plugin test`, mocked engine) | One and several requests, tool delay, interrupted turns, missing usage, subagents and their models, costs, tool rows with and without timing hooks, kept rows, a full store, chunks passed through unchanged |
| Manual, desktop app | Rows appear under each reply and align; resumed session; the saved transcript does not contain them |

`npm run check` runs the type check, `plugin validate` and `plugin test`. There is no hosted CI.

## 9. Verified
- The desktop app draws the rows under replies, with tool rows, subagent rows, amounts with `≈`, models and cut labels.
- A drawn reply is named `msg_...-t0`, the API message id; the id is read from the transcript, and real rows were not marked `matched by text`.
- Headless runs: token, time and cost figures matched each run's reported totals, for the main row, subagent rows and a background subagent across two replies; elapsed 7.5 s against 7,475 ms reported.
- A subagent started on haiku under a sonnet session is named `haiku-5-5` on its row.
- The saved transcript contains none of the row text, and rows survive an app restart.

## 10. Known limits

| Limit | Effect |
|---|---|
| Matching depends on the transcript format and on the desktop naming a block `msg_...-t<n>`, neither documented | Rows fall back to `matched by text`, or do not appear. The likeliest part to break after an app update |
| The terminal may name reply blocks differently | Rows may not appear there |
| Team and Enterprise logins | No tool run times unless the organization deploys the plugin (README) |
| A subagent finishes and no later reply appears | Its row is never shown |
| A subagent whose end is never reported | Can stay `still running` |
| Rows held in memory until shown | A plugin reload loses finished subagents and tool calls not yet shown |
| Replies past the newest 1,000, or matched only by text | Not kept; nothing after a restart |
| The store is capped at 4 MiB | The oldest replies are dropped first |
| Tool calls that ran at the same time | Each counted in full, so their sum can exceed the wall-clock time |
| Gaps around tool calls (about 0.6 to 0.9 s each) | In `⏱`, not itemized |
| Column scaling comes from one measurement | A label with many wide letters could wrap in the desktop app |
| Not verified: workflow subagents, live interrupts, `/clear`, long sessions, models without a known price, the column spacing in the desktop app | Behavior unknown |
| The mod interface changes in a later Claude Code | The plugin stops loading or misreports; rerun `npm run check` after updates |
