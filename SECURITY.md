# Security and privacy

Token Spend Ticker sends nothing anywhere. It makes no network requests, starts no processes, asks the model nothing, keeps no conversation text, and never changes what you send to Claude or what Claude sends back. Everything it keeps stays on your machine, in a file you can open and delete.

**The ticker figures are never sent to the model.** They are not added to your prompts, to the conversation's context, to tool results or to anything Claude Code sends with a request. They are drawn on your screen, under the reply, and nowhere else. The model works exactly as it would without the plugin.

The plugin is a ticker, not an auditing or accounting tool: it shows each reply's figures as it goes by.

This page sets out exactly what it touches, so you can check each claim against the code. It describes the plugin as of Claude Code 2.1.335.

## Summary

| Question | Answer |
| --- | --- |
| Does it upload or send anything? | No. It has no way to: see [The sandbox](#the-sandbox) |
| Does it read my messages? | It sees reply text as Claude Code passes it by, uses it only to tell replies apart, and keeps none of it. See [What it reads](#what-it-reads) |
| Is anything sent to the model? | No. The figures are drawn on screen only; nothing is added to prompts, context or tool results |
| What does it keep? | Only each reply's ticker row, stored by that reply's message ID, so it can be matched back to that reply after a restart: figures, model names, tool names and subagent task names, for the newest 1,000 replies, in one local file. See [What it keeps](#what-it-keeps) |
| Does it change my conversations? | No. Every request, response and stored message passes through unchanged, and the rows never reach the model |
| Does it cost tokens? | No. It makes no model requests |
| Does it have dependencies? | None at run time. The development tooling uses one package, TypeScript |
| Does it collect telemetry? | No |

## The sandbox

The plugin is a Claude Code [mod](https://code.claude.com/docs/en/plugins/mods/overview): a hooks module that Claude Code loads and calls. A hooks module has no Node.js APIs and no network or file access of its own. It can reach the outside only through the calls Claude Code hands it (`$`), and each of those is one Claude Code itself runs and controls.

This plugin uses these calls, and no others:

| Call | What it is used for |
| --- | --- |
| `$.session.info` | The path of the current session's transcript file |
| `$.fs.stat`, `$.fs.read` | The size of that file, and its last 1 MB (below) |
| `$.session.usage` | The session's estimated cost |
| `$.agent.list` | Each subagent's task name and estimated cost |
| `$.clock.now`, `$.clock.sleep` | Timing requests; a 100 ms wait while the transcript catches up |
| `$.state.get`, `$.state.set` | Holding the rows in memory for this session |
| `$.store.get`, `$.store.set`, `$.store.keys`, `$.store.delete` | Keeping rows across restarts (below) |
| `$.ui.resolve` | Getting the elements to draw the rows with |
| `$.ui.log` | One line when something fails (below) |

It does not use the calls that could reach beyond your machine or act for you: no model requests (`$.model`), no processes (`$.process`), no tools (`$.tool`), no MCP servers (`$.mcp`), no telemetry (`$.telemetry`), no prompts or dialogs, and no file writes of its own: `$.fs` is used only to read, and the one file kept is written by Claude Code's store.

You don't have to take this list on trust. `claude plugin validate .` reads the module and prints every event it hooks and every call it makes; run it in the repository folder.

## What it reads

| What | When | What it takes from it |
| --- | --- | --- |
| Each model request's stream | While Claude answers | When the request was sent and ended, the input, cache-read, cache-write and output token counts and the model name from the final usage report. Every piece of the response is passed on unchanged; its text is not looked at |
| Each message stored in the conversation | As Claude Code stores it | For tool calls: the tool's name, the call's id, and whether it failed. For replies: the message's id, and whether it has any text. Not the text, and not tool inputs or outputs |
| The reply text | When a reply ends and when it is drawn | A fingerprint (its length and a short code worked out from it), used only to match the reply to its totals. The text itself is not kept |
| The last 1 MB of the session's transcript file | Once after each reply | It looks for the one line with the reply's id and takes the API message id from it. Nothing else in the file is used or kept |
| Tool run times | After each tool call, from Claude Code's `PostToolUse` events | The tool's name, the call's id, and how long it ran. Not its input or output |
| The session's and each subagent's cost | At the start and end of each reply, and after each subagent request | The estimated dollar figures, and each subagent's task name |

So the plugin does see your conversation pass by, as any plugin that draws under replies must. What matters is what it does with it: it reads only the fields listed above, and none of the conversation's text leaves the moment it is used.

## What it keeps

**In memory, for the session:** the rows it draws, and until a reply is drawn, its tool calls and finished subagents. Gone when Claude Code closes.

**On disk, across restarts:** the only thing kept is each reply's ticker row, stored by that reply's message ID, so that after a restart or a resumed session the row is matched back to that reply by its ID. Nothing else is stored, and a reply whose ID can't be read is not stored at all. The rows of the newest 1,000 replies are kept, in Claude Code's own plugin store: a file in `plugins/store/` under Claude Code's configuration folder (`~/.claude` by default), whose name starts with `token-spend-ticker`. Each entry holds:

- the reply's message ID and the fingerprint of its text, as its label (see below);
- the figures on the rows: rates, token counts, times, estimated amounts;
- model names, tool names, call counts, and subagent task names.

Subagent task names are the short descriptions Claude gives a subagent when it starts one, such as "Summarize lake file". They can mention a file or topic from your work, so the file is as private as your session's own records. It never holds reply text, prompts, tool inputs or outputs, file contents or credentials.

This is one whole entry, for a reply that ran two tools and a subagent. The message ID is made up; the rest is what the file holds, word for word, just as the rows are drawn:

```json
{
  "msg_01AbCdEfGhIjKlMnOpQrStUv:767-d361b80": [
    { "label": "main", "rate": "84.4 tok/s",
      "detail": "3 / 41,200 / 1,581 · 18.7 s · ⏱ 29.7 s · ≈$0.24 | ≈$0.25 · sonnet-5-5" },
    { "label": "↳ PowerShell", "rate": "6.4 s", "detail": "2 calls · longest 5.7 s" },
    { "label": "↳ Read", "rate": "9 ms", "detail": "1 call · 1 failed" },
    { "label": "Summarize lake file", "rate": "116.2 tok/s",
      "detail": "2 / 5,120 / 368 · 3.2 s · tools 51 ms · ≈$0.01 · haiku-5-5" }
  ]
}
```

The key is the reply's message ID, then the reply's length (767 characters) and a 32-bit hash of its text (`d361b80`), which together match the row back to its reply. The hash can't be turned back into the text; someone who already had a reply's exact text could only check whether it matches.

### How a row finds its reply, in plain English

**Why it needs a label at all.** The plugin works out a reply's totals at one moment, when Claude finishes answering, and Claude Code draws the reply on screen at another, sometimes much later: when you scroll back, switch sessions or restart. Claude Code doesn't hand the plugin anything that links the two. So the plugin files the totals under a label it can work out again at drawing time, and looks them up there. Without that, the totals would land under the wrong reply, under every reply, or nowhere.

The label has two parts, each there for a reason:

1. **The reply's message ID** (`msg_01AbCd…`). Every reply Claude sends already has one, and the desktop app names each reply it draws after it. That is what lets the plugin find the right reply again, even after a restart, and keeps two replies with the same words (two "Done."s) apart.
2. **A fingerprint of the reply's text** (`767-d361b80`): the number of characters, and a short code worked out from the text. It's there for two reasons. First, one reply can show up on screen as a few separate pieces of text, all with the same message ID; the fingerprint tells the plugin which piece is the actual answer, so the totals go under that piece and not under every piece. Second, it's the backup: the message ID comes from parts of Claude Code that aren't a documented interface and could change in an update, and if that happens, the fingerprint still lets the totals appear under the right reply instead of vanishing.

The fingerprint is made in memory, used to file and find the totals, and that's all. The text it came from is thrown away straight after; it is never saved, logged or sent anywhere. And the fingerprint is not a copy of the text: you can't get the words back from it, any more than you can rebuild a book from its page count.

If the message ID can't be found, the plugin still matches the totals to the reply on your screen by the fingerprint alone, and the row says `matched by text`. Those totals are shown for that session only and never saved.

**A rolling window.** Each time a reply is kept, the oldest entries are deleted first so that no more than 1,000 remain. An entry takes about half a kilobyte, so 1,000 come to well under a megabyte. Claude Code caps a plugin's store at 4 MiB; if it ever refuses a write, the oldest quarter is dropped and the write tried once more. Uninstalling the plugin leaves the file behind; delete it to remove everything the plugin kept.

**In your conversations:** nothing. The rows are drawn on screen and never written into the conversation. They never reach the model, now or in any later request, and are not in the saved transcript.

**Notices:** if something fails (the transcript can't be read, a cost can't be read, the store refuses a write), the plugin writes one dim line saying so. Claude Code shows it in the conversation view, not to the model, and, when debug logging is on, in its debug log. The line holds the error Claude Code returned, which can include a local file path.

## What it changes

Nothing in your work. Each hook passes Claude Code's own data on unchanged: model requests and their responses, stored messages, tool events and drawn replies. The only thing it adds is the rows drawn under a reply.

## Organization settings

On a Team or Enterprise login, Claude Code applies its own guard to plugins you install yourself, which withholds the `PostToolUse` events this plugin uses for tool run times. The plugin then shows tool calls without times. An administrator can deploy it for the organization instead (README, Deploying for an organization), which lets those events through and gives the plugin nothing further.

## Development tooling

None of this is part of the installed plugin.

- `package.json` has one development dependency, TypeScript, pinned with `package-lock.json`. It defines no install scripts.
- `npm run check` runs the TypeScript check and Claude Code's own `plugin validate` and `plugin test` on your machine. The check writes a temporary config to the system temp folder and deletes it afterwards.
- The tests run against a mocked Claude Code and make no model requests.

## Checking it yourself

1. Read `hooks/register.tsx`, about 280 lines. Every hook and every call is there.
2. Run `claude plugin validate .` and compare its list of hooks and calls with the tables above.
3. Search the code for network or process access; there is none, and the sandbox would refuse it.
4. Open the store file named above and see what it holds.
5. Open a session transcript and confirm the rows are not in it.

## Reporting a problem

Report a suspected security problem privately through **Report a vulnerability** on the repository's Security tab, not in a public issue. This is a personal project without support, so there is no promised response time.
