# Token Spend Ticker

*Tokens per second and estimated spend for every Claude reply, right under it.*

A Claude Code plugin for the Claude desktop app (Code tab). It is a [mod](https://code.claude.com/docs/en/plugins/mods/overview), a plugin that runs code inside Claude Code, which is how it can draw under each reply. Under each reply it shows what Claude Code doesn't: how fast that reply was generated, what it alone cost, how long each tool ran, and what each subagent took, on which model.

It is a ticker: figures for each reply as it goes by, drawn on your screen and never sent to the model. It is not an audit, a usage report or a bill.

> **Personal project, offered as is.** There is no support, and no promise it keeps working. It hooks parts of Claude Code that are marked early access and can change in any release, so an update to Claude Code may break it without warning. Issues and pull requests may go unanswered. It is not made, endorsed or reviewed by Anthropic.

## What it's for

Claude Code tells you little about each reply as it happens. The ticker puts the figures where you are already looking, so you can see, reply by reply:

- **How fast the model you're using really is,** and whether that changes by model, by time of day, or when subagents take over.
- **What each reply, tool and subagent weighs at API prices,** so you notice the expensive turns while you work, not at the end of the month.
- **Which model did the work,** including subagents that run on a different model from the main conversation.

**An example: weighing a plan change.** Say your organization is on a Team plan, where usage inside each seat's allowance isn't billed in dollars, and you're deciding whether to move to an Enterprise plan billed by usage. Work normally for a while with the ticker on. The `≈` amount under each reply, and the session `total`, show what that same work would have cost at API list prices, request by request. That gives you a grounded feel for what usage-based billing would cost your team. If your organization has negotiated rates, an administrator can set them in managed settings (`modelPricing`), and the amounts follow them. These are still estimates: the indication is real, the invoice is the final word.

## What the rows mean

    ⚡ main                101.6 tok/s   41 / 612,440 / 887 · 8.7 s · ⏱ 17.9 s · ≈$0.19 | ≈$0.19 · opus-5-5
       ↳ PowerShell        5.7 s         1 call
       ↳ Read              28 ms         2 calls · longest 24 ms · 1 failed
       Summarize lake file 85.5 tok/s    9 / 5,120 / 123 · 1.4 s · tools 7 ms · ≈$0.12 · haiku-5-5

**Rate (`tok/s`):** output tokens divided by the time from each model request being sent to the end of its response, summed over the turn. Thinking and the initial wait count; tool run time does not. Requests that cannot be measured are left out and named on the row.

**Tokens (`input / cache / output`):** three figures, always in that order, each exact and summed over the turn's model requests. They are billed at different rates, so they are not added together. Input is the new input, cache is what was read from or written to the prompt cache (re-read on every request, so it is usually by far the largest), and output is what the model generated, thinking included. The rate is made from the output figure and the time that took, which follows.

**`⏱`:** how long the whole turn took, tools and gaps included.

**Dollar amounts (`≈`):** what that reply would cost at Anthropic's API list prices, in dollars and cents, rounded up. The `main` row adds the session's total so far after a `|`: reply amount, then total. The `≈` marks every amount as an **estimate, not a bill**:

- It is Claude Code's own figure, worked out on your machine from the token counts at API list price, or at the rates your organization's admin set in managed settings (`modelPricing`). It can be higher or lower than what is actually charged.
- **On a Pro, Max, Team or Enterprise plan you are not charged per token**: usage inside your plan's allowance costs nothing extra. There, read the amount as how heavy a reply was at API prices, useful for comparing replies, subagents and models, not as money spent.
- On the API, Bedrock, Vertex or Foundry, your provider's bill is the real figure.
- Do not bill anyone or make a financial decision from these amounts.

`$?` means the amount could not be read.

**Model:** the last item on a row is the model that served it, as the API reports it (`claude-opus-5-5` is shown as `opus-5-5`). A turn that used two models names both, `opus-5-5 + sonnet-5-5`; `model ?` means none was reported. A subagent row names its own model, which may differ from the main one.

**Tool rows (`↳`):** one per tool used in the reply, with its total run time (without permission prompts), how many calls, the longest when there were several, and how many failed. Calls that ran at the same time are each counted in full.

**Subagents:** each gets its own row, named after its task, on the first reply after it finishes, with its own rate, amount, tool time and model. One still running when a reply ends is listed as `still running`. Each finished run is reported once; one that finishes after the last reply is not shown.

A long row wraps only at the ` · ` between figures, so the three token figures and the two amounts are never split across lines.

Names longer than 20 characters are cut with `…`. A row that ends with `matched by text` could not be tied to its reply by id; two identical replies could then share figures.

### Tools on Team and Enterprise plans

Tool run times come from Claude Code's `PostToolUse` hooks, which Claude Code withholds from plugins you install yourself when you sign in to a Team or Enterprise organization. The tools are still listed, with their calls and failures, read from the conversation, but with no time:

       ↳ Bash              no time       2 calls · 1 failed · org plan blocks timing

An organization admin can get the times back by deploying the plugin for the organization; see [Deploying for an organization](#deploying-for-an-organization).

## Security and privacy

**Nothing leaves your machine.** The plugin makes no network requests, starts no processes, asks the model nothing (so it costs no tokens), collects no telemetry and has no dependencies. Claude Code runs it in a sandbox with no network or file access of its own; it can only use the handful of Claude Code calls listed in [SECURITY.md](SECURITY.md), and `claude plugin validate .` prints that list for you to check.

- **It keeps no conversation text.** It sees replies pass by, as anything that draws under them must, and takes only what the rows need: timings, token counts, model names, tool names, tool failures, and estimated cost. The only use it makes of reply text is a fingerprint (its length and a short code worked out from it) that matches each reply to its totals; the text itself is never kept, and the words can't be rebuilt from the fingerprint.
- **The figures are never sent to the model.** They are drawn on your screen only: not added to prompts, context or tool results, and not written into your saved conversations.
- **It changes nothing.** Requests, responses and stored messages pass through untouched.
- **What it keeps, and why:** only each reply's ticker row, stored by that reply's message ID so it can be matched back to that reply after a restart, for the newest 1,000 replies: figures, model names, tool names and subagent task names, in one file in Claude Code's plugin store on your machine (at most 4 MiB, oldest dropped first). Delete that file to remove it all.
- **Transcript tail:** after each reply it reads the end of the session's local transcript file only to find that reply's message id.

[SECURITY.md](SECURITY.md) sets out every call, every field read and everything kept, with steps to verify each claim yourself and how to report a problem.

## Install

You need Claude Code 2.1.287 or later, the first version with mods; this was built and tested with 2.1.335.

    git clone https://github.com/jvonruden/token-spend-ticker.git
    cd token-spend-ticker
    claude plugin marketplace add ./
    claude plugin install token-spend-ticker@token-spend-ticker

Then start a new session. Claude Code reads the plugin from that folder, so keep it on `main`.

## Remove

    claude plugin uninstall token-spend-ticker@token-spend-ticker
    claude plugin marketplace remove token-spend-ticker

## Deploying for an organization

On a Team or Enterprise login, a plugin you install yourself gets no tool run times. One the organization deploys does. An admin adds this to the organization's managed settings, either server-managed settings in the Claude admin console or a `managed-settings.json` file:

```json
{
  "extraKnownMarketplaces": {
    "token-spend-ticker": {
      "source": { "source": "github", "repo": "jvonruden/token-spend-ticker" }
    }
  },
  "enabledPlugins": { "token-spend-ticker@token-spend-ticker": true }
}
```

Both entries are needed, and the marketplace must be a remote source such as GitHub; a local folder stays a personal install. Claude Code checks the installed copy against what it fetched, so a copy edited in place runs without its hooks. On a machine that already has the personal install, remove it first.

### Optional instead of forced

> **Unverified.** This follows Claude Code's documentation and its 2.1.335 type declarations. It has not been tried on a Team account yet.

The settings above install the plugin for everyone in the organization, and nobody can turn it off. On a Team plan they cannot be limited to some people; that needs Enterprise groups. Other ways to set it up:

| Setup | Who runs it | Tool times |
| --- | --- | --- |
| Admin console: `extraKnownMarketplaces` only | Whoever installs it | No: their own install, so blocked like any other |
| Admin console: both entries | Everyone, no opting out | Yes |
| `managed-settings.json` on one machine, both entries | That machine only | Expected yes |

- **Available, not forced:** put only the `extraKnownMarketplaces` entry in the admin console. Each person who wants the plugin runs `claude plugin install token-spend-ticker@token-spend-ticker`. Only a mod the organization turns on through managed `enabledPlugins` counts as the organization's, so these installs show tool calls with `org plan blocks timing`.
- **Forced on one machine:** put both entries in that machine's `managed-settings.json`, in the system folder Claude Code's [managed settings documentation](https://code.claude.com/docs/en/managed-settings) gives for each operating system. Writing there needs admin rights on that machine. If the organization also has settings in the admin console, those win and the file is ignored, unless the console settings include `"managedSourcesBehavior": "merge"`.
- **Both:** the marketplace-only entry in the console for everyone who wants the plugin, and the file on the machines that should have it forced on with timings. This needs the `merge` setting above.

To check after a full restart of Claude Code: `/status` lists the managed sources under Setting sources, `claude plugin list` shows the plugin coming from GitHub, and a tool row shows a time instead of `org plan blocks timing`. If it still says that, start with `claude --debug` and look for a line beginning `listed mod`.

## What it relies on

Claude Code's mod interface is early access. This is what the plugin uses, and how firmly each part is documented, as of Claude Code 2.1.335:

| Part | Used for | Standing |
| --- | --- | --- |
| `turn.start`, `turn.step`, `turn.complete` | Timing each model request, its output tokens and its model | Documented mod events |
| `session.append` (`response`, `tool-result`) | The reply's id, and the tool calls made, with failures | Documented mod event; these doors are not blocked under managed settings |
| `ui.render` on `AssistantMessage` | Drawing the rows under a reply | Documented render site (terminal, desktop, VS Code) |
| `classic.PostToolUse`, `classic.PostToolUseFailure` | Tool run times | Documented, but withheld from plugins you install yourself on Team and Enterprise logins |
| `$.store`, `$.state`, `$.clock.now`, `$.session.usage`, `$.agent.list`, `$.fs.read`, `$.fs.stat` | Keeping rows, costs, subagent names, the transcript tail | Documented `$` calls; `$.fs.read` and the store are each capped at 4 MiB |
| `$.session.info`, `$.clock.sleep` | Finding the transcript file; waiting for it to be written | In this build's type declarations, not in the published mod docs |
| The transcript's file format, and the desktop app's `msg_…-t0` ids for drawn replies | Tying the rows to the right reply | Not an interface at all: the likeliest part to break. When it does, rows fall back to `matched by text` |

Limits that apply: a hook may run for 10 seconds, and redraws are capped at 10 a second. Mods do not run in WSL sessions. How the figures are measured, and what that rests on, is in [docs/DESIGN.md](docs/DESIGN.md).

## Develop

The plugin itself has no dependencies. The tooling needs Node.js; `npm install` brings in TypeScript.

    npm install
    npm run check        # typecheck, then validate, then test

- `npm run typecheck` checks `hooks/` and `types/` with `tsc` against Claude Code's own type declarations. Claude Code writes those, so they are not in the repo: the script uses `CLAUDE_CODE_TYPES` if set, else `.claude-plugin/types/` (written when Claude Code loads the plugin from this folder), else the newest copy the plugin-authoring skill left in your temp folder.
- `npm run validate` and `npm run test` run `claude plugin validate .` and `claude plugin test .` with the desktop app's Claude Code when `CLAUDE_CODE_EXECPATH` is set, else `claude` on your PATH.

## License

[MIT](LICENSE).
