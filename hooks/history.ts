/**
 * Rows kept in the mod's own store, so they come back after a resume or a
 * restart without being written into the conversation's transcript.
 */

/** How many replies are kept; past it the oldest are dropped. */
export const KEPT_REPLIES = 1000

/** The keys to delete so no more than `limit` remain, given oldest first. */
export const excess = (keys: readonly string[], limit: number): string[] =>
  keys.slice(0, Math.max(0, keys.length - limit))

/** The keys to delete before `id` is written, so at most `limit` remain with it. */
export const makeRoom = (keys: readonly string[], id: string, limit: number): string[] =>
  excess(keys.filter(key => key !== id), Math.max(0, limit - 1))

/** The oldest quarter of the keys other than `id`, at least one: dropped when a write is refused. */
export const shed = (keys: readonly string[], id: string): string[] => {
  const others = keys.filter(key => key !== id)
  return others.slice(0, Math.max(1, Math.ceil(others.length / 4)))
}
