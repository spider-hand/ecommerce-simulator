import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { KafkaJS } from '@confluentinc/kafka-javascript'
import { startOutboxRelay } from '../../../src/events/outbox-relay.ts'

function setup(t: TestContext, ...ids: string[]) {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const pending = ids.map(orderId => ({
    orderId, payload: { orderId }, createdAt: new Date(), publishedAt: null,
  }))
  const published = new Set<string>()
  const outbox = {
    listPending: t.mock.fn(async () => pending.filter(row => !published.has(row.orderId)).slice(0, 100)),
    markPublished: t.mock.fn(async (id: string) => { published.add(id) }),
  }

  const producer = {
    connect: t.mock.fn(async () => {}),
    send: t.mock.fn(async (_record: KafkaJS.ProducerRecord): Promise<KafkaJS.RecordMetadata[]> => []),
    disconnect: t.mock.fn(async () => {}),
  }
  const createProducer = t.mock.fn(() => producer)
  const onError = t.mock.fn()
  const start = () => startOutboxRelay(outbox, createProducer, onError)
  const sentKeys = () => producer.send.mock.calls.map(call => call.arguments[0].messages[0].key)

  return { outbox, producer, createProducer, onError, start, sentKeys, published }
}

test('drains full batches immediately and waits after a partial or empty batch', async t => {
  // Include an exact multiple so the last full batch requires an empty read.
  for (const count of [200, 250]) {
    await t.test(String(count) + ' pending orders', async t => {
      const ids = Array.from({ length: count }, (_, i) => String(i))
      const { outbox, start, sentKeys } = setup(t, ...ids)

      // Let all deliveries finish without advancing the polling clock.
      const stop = start()
      t.after(stop)

      await setImmediate()

      // The third read returns zero or fifty rows. Both resume normal polling.
      assert.deepEqual(sentKeys(), ids)
      assert.equal(outbox.listPending.mock.callCount(), 3)

      t.mock.timers.tick(999)
      assert.equal(outbox.listPending.mock.callCount(), 3)

      t.mock.timers.tick(1)
      assert.equal(outbox.listPending.mock.callCount(), 4)
    })
  }
})

test('polls one second after completion and never overlaps a pending delivery', async t => {
  // Hold Kafka's response while advancing the clock.
  const { outbox, producer, start, sentKeys, published } = setup(t, 'A')
  const ack = Promise.withResolvers<KafkaJS.RecordMetadata[]>()

  producer.send.mock.mockImplementationOnce(() => ack.promise)

  const stop = start()
  t.after(stop)

  await setImmediate()
  t.mock.timers.tick(3000)
  await setImmediate()

  // No second read or publication update is allowed before the ACK.
  assert.equal(outbox.listPending.mock.callCount(), 1)
  assert.equal(published.size, 0)

  // Release the ACK and advance to the next poll.
  ack.resolve([])
  await setImmediate()
  t.mock.timers.tick(999)

  assert.equal(outbox.listPending.mock.callCount(), 1)

  t.mock.timers.tick(1)
  await setImmediate()

  // The next read excludes the published row.
  assert.equal(outbox.listPending.mock.callCount(), 2)
  assert.deepEqual([...published], ['A'])
  assert.deepEqual(sentKeys(), ['A'])
})

for (const failure of ['send', 'markPublished'] as const) {
  test(`a failed ${failure} stops the batch and retries the same order before later rows`, async t => {
    // Fail only the second order, either during delivery or after the ACK.
    const { outbox, producer, onError, start, sentKeys, published } = setup(t, 'A', 'B', 'C')
    const error = new Error(failure)
    const fail = async () => { throw error }

    if (failure === 'send') producer.send.mock.mockImplementationOnce(fail, 1)
    else outbox.markPublished.mock.mockImplementationOnce(fail, 1)

    // Process the first batch.
    const stop = start()
    t.after(stop)

    await setImmediate()

    // Only A is complete. C must wait for B.
    assert.equal(onError.mock.calls[0].arguments[0], error)
    assert.deepEqual([...published], ['A'])
    assert.deepEqual(sentKeys(), ['A', 'B'])

    // Retry after the fixed delay.
    t.mock.timers.tick(1000)
    await setImmediate()

    // Retry B unchanged and reuse the connection.
    assert.deepEqual(sentKeys(), ['A', 'B', 'B', 'C'])
    assert.deepEqual(producer.send.mock.calls[1].arguments, producer.send.mock.calls[2].arguments)
    assert.deepEqual([...published], ['A', 'B', 'C'])
    assert.equal(producer.connect.mock.callCount(), 1)
  })
}

test('a failed initial connection is replaced and stopping cancels the next poll', async t => {
  // Kafka is unavailable when the first order arrives.
  const { outbox, createProducer, producer, start, sentKeys } = setup(t, 'A')

  producer.connect.mock.mockImplementationOnce(async () => { throw new Error('offline') })

  // Allow a retry, then stop during the wait between polls.
  const stop = start()

  await setImmediate()
  t.mock.timers.tick(1000)
  await setImmediate()
  await stop()
  t.mock.timers.tick(2000)

  // The retry used a new factory call and no more reads occurred after shutdown.
  assert.equal(createProducer.mock.callCount(), 2)
  assert.deepEqual(sentKeys(), ['A'])
  assert.equal(producer.disconnect.mock.callCount(), 1)
  assert.equal(outbox.listPending.mock.callCount(), 2)
})

test('shutdown finishes the in-flight order without starting the next one', async t => {
  // Delay the first ACK with another order waiting.
  const { producer, outbox, start, sentKeys, published } = setup(t, 'A', 'B')
  const ack = Promise.withResolvers<KafkaJS.RecordMetadata[]>()

  producer.send.mock.mockImplementationOnce(() => ack.promise)

  const stop = start()

  await setImmediate()

  // Stop while A is still being sent, then acknowledge it.
  const stopping = stop()

  assert.equal(producer.disconnect.mock.callCount(), 0)

  ack.resolve([])
  await stopping
  t.mock.timers.tick(2000)

  // Only A is marked, and the relay stays stopped.
  assert.deepEqual([...published], ['A'])
  assert.deepEqual(sentKeys(), ['A'])
  assert.equal(producer.disconnect.mock.callCount(), 1)
  assert.equal(outbox.listPending.mock.callCount(), 1)
})
