// Type-checks the mod (hooks/, types/) against Claude Code's own declarations.
//
// The declarations are written by Claude Code, never kept in the repo. They are
// looked for, in order:
//   1. CLAUDE_CODE_TYPES: a path to claude-code.d.ts, or to a types folder.
//   2. .claude-plugin/types/, which Claude Code lays beside the mod when it loads
//      it from a folder you own (gitignored).
//   3. The newest copy the plugin-authoring skill wrote under the system temp
//      folder (<tmp>/claude/bundled-skills/<version>/*/plugin-authoring/types/).
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const laid = join(root, '.claude-plugin', 'types')

const children = folder => {
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}

const newestBundled = () => {
  const base = join(tmpdir(), 'claude', 'bundled-skills')
  const found = children(base).flatMap(version =>
    children(join(base, version))
      .map(build => join(base, version, build, 'plugin-authoring', 'types', 'claude-code.d.ts'))
      .filter(file => existsSync(file)),
  )
  return found.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
}

const types =
  process.env.CLAUDE_CODE_TYPES ??
  (existsSync(join(laid, 'claude-code', 'index.d.ts')) ? laid : undefined) ??
  newestBundled()

if (types === undefined || !existsSync(types)) {
  console.error(
    [
      'typecheck: no Claude Code type declarations found.',
      'Load the mod once from this folder (claude --plugin-dir .) so Claude Code writes .claude-plugin/types/,',
      'or set CLAUDE_CODE_TYPES to a claude-code.d.ts file.',
    ].join('\n'),
  )
  process.exit(2)
}

const declarations = statSync(types).isDirectory() ? join(types, 'claude-code', 'index.d.ts') : types
const writtenBy = readFileSync(declarations, 'utf8').split('\n', 1)[0]
console.log(`typecheck: using ${types}`)
console.log(`typecheck: ${writtenBy.replace(/^\/\/\s*/, '')}`)

const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc')
if (!existsSync(tsc)) {
  console.error('typecheck: TypeScript is not installed; run npm install first.')
  process.exit(2)
}

// A throwaway config in the system temp folder, deleted after the run, so no file with this
// machine's paths is ever written into the repo.
const slash = path => path.replaceAll('\\', '/')
const work = mkdtempSync(join(tmpdir(), 'token-spend-ticker-tsc-'))
const config = join(work, 'tsconfig.json')
const mine = ['hooks', 'types'].map(part => `${slash(root)}/${part}`)
const include = statSync(types).isDirectory() ? [slash(types), ...mine] : mine
const files = statSync(types).isDirectory() ? [] : [slash(types)]
writeFileSync(config, JSON.stringify({ extends: `${slash(root)}/tsconfig.json`, include, files }, null, 2))

let status = 1
try {
  const quoted = process.platform === 'win32' ? `"${config}"` : config
  status = spawnSync(tsc, ['-p', quoted], { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1
} finally {
  rmSync(work, { recursive: true, force: true })
}
if (status === 0) console.log('typecheck: no type errors')
process.exit(status)
