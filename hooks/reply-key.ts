/** The id a reply's line is kept under: a short digest of the reply's text. */
export const replyKey = (text: string): string => {
  const body = text.trim()
  let hash = 0x811c9dc5
  for (let index = 0; index < body.length; index += 1) {
    hash = Math.imul(hash ^ body.charCodeAt(index), 0x01000193) >>> 0
  }
  return `${body.length}-${hash.toString(16)}`
}
