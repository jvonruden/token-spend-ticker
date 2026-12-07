import { expect, test } from 'claude-code/testing'

import { messageIdOfDrawn, messageIdOfRow } from './reply-id'

const row = (uuid: string, id: string) => JSON.stringify({ uuid, message: { id } })

test('the message id is read from the row with that uuid', () => {
  const tail = ['cut-off "u2"}', row('u1', 'msg_1'), row('u2', 'msg_2'), JSON.stringify({ parentUuid: 'u2' })]

  expect(messageIdOfRow(tail.join('\n'), 'u2')).toBe('msg_2')
})

test('a row that is not in the tail has no message id', () => {
  expect(messageIdOfRow(row('u1', 'msg_1'), 'u9')).toBeUndefined()
})

test('the block suffix is dropped from a drawn reply id', () => {
  expect(messageIdOfDrawn('msg_011ChjNHna2hN9jQ1WNBcQPq-t0')).toBe('msg_011ChjNHna2hN9jQ1WNBcQPq')
})
