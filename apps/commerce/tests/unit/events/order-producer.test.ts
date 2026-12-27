import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { KafkaJS } from '@confluentinc/kafka-javascript'
import payload from '../../../src/events/order-created.example.json' with { type: 'json' }
import { publishOrderCreated } from '../../../src/events/order-producer.ts'

const event = { orderId: payload.orderId, payload }

test('publishing waits for Kafka to acknowledge the order', async t => {
  // Hold the delivery acknowledgement until the test releases it.
  const ack = Promise.withResolvers<KafkaJS.RecordMetadata[]>()
  const send = t.mock.fn((_record: KafkaJS.ProducerRecord) => ack.promise)
  let published = false

  // Start sending and let any immediately resolved promise settle.
  const result = publishOrderCreated({ send }, event).then(() => { published = true })

  await setImmediate()

  // Exactly one keyed message is in flight, and success is still pending.
  assert.equal(send.mock.callCount(), 1)
  assert.deepEqual(send.mock.calls[0].arguments[0], {
    topic: 'order-created',
    messages: [{ key: payload.orderId, value: JSON.stringify(payload) }],
  })
  assert.equal(published, false)

  // Acknowledgement completes the operation.
  ack.resolve([{ topicName: 'order-created', partition: 0, errorCode: 0 }])
  await result

  assert.equal(published, true)
})

test('publishing propagates Kafka delivery failures to the caller', async () => {
  // Simulate a rejected send.
  const failure = new Error('Delivery timed out')
  const producer = { send: async () => { throw failure } }

  // Publish the same order as in the success case.
  const result = publishOrderCreated(producer, event)

  // Preserve the original error for the caller.
  await assert.rejects(result, error => error === failure)
})
