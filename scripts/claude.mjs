// Runs the Claude Code that the desktop app ships ($CLAUDE_CODE_EXECPATH) when it is set,
// else `claude` on PATH, so the mod is checked by the build that will load it.
import { spawnSync } from 'node:child_process'

const claude = process.env.CLAUDE_CODE_EXECPATH || 'claude'
const run = spawnSync(claude, process.argv.slice(2), { stdio: 'inherit', shell: !process.env.CLAUDE_CODE_EXECPATH && process.platform === 'win32' })
if (run.error) console.error(`claude: ${run.error.message}`)
process.exit(run.status ?? 1)
