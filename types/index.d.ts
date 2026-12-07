export type StatsRow = { label: string; rate: string; detail: string }

declare module 'claude-code' {
  interface PluginState {
    'token-spend-ticker': {
      /** The rows to draw under a reply block, one member per reply key. */
      line: StateFamily<StatsRow[]>
    }
  }
}
