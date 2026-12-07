/**
 * The desktop app names a drawn reply block after the API message, as
 * `msg_...-t0`. The mod only learns the stored row's uuid, so the message id
 * is read from that row in the session's transcript file.
 */
export const messageIdOfRow = (transcriptTail: string, uuid: string): string | undefined => {
  const lines = transcriptTail.split('\n')
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index] ?? ''
    if (!line.includes(uuid)) continue
    try {
      const row = JSON.parse(line) as { uuid?: unknown; message?: { id?: unknown } }
      if (row.uuid === uuid && typeof row.message?.id === 'string') return row.message.id
    } catch {
      // A line cut by the start of the tail is not a row; keep looking.
    }
  }
  return undefined
}

/** The message a drawn block belongs to: its id without the `-t<n>` block suffix. */
export const messageIdOfDrawn = (requestId: string): string => requestId.replace(/-t\d+$/, '')

/** The state id for one reply block of one message. */
export const blockId = (messageId: string, textKey: string): string => `${messageId}:${textKey}`
