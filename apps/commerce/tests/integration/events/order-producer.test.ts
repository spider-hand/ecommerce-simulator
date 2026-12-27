import assert from 'node:assert/strict'
import test from 'node:test'
import { KafkaJS } from '@confluentinc/kafka-javascript'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { fullFormats } from 'ajv-formats/dist/formats.js'
import payload from '../../../src/events/order-created.example.json' with { type: 'json' }
import schema from '../../../src/events/order-created.schema.json' with { type: 'json' }
import { createOrderProducer, publishOrderCreated } from '../../../src/events/order-producer.ts'
import { startKafka } from '../kafka.ts'

test('Kafka delivers the original OrderCreated JSON keyed by order ID', async t => {
  // Use a fresh topic so no previous delivery can satisfy this test.
  const broker = await startKafka(t)
  const producer = createOrderProducer(broker)
  const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: [broker] } })
  const consumer = kafka.consumer({ kafkaJS: { groupId: 'order-test', fromBeginning: true } })
  const received = Promise.withResolvers<KafkaJS.KafkaMessage>()
  const validate = new Ajv2020({ formats: fullFormats }).compile(schema)

  try {
    await producer.connect()
    await consumer.connect()

    await consumer.subscribe({ topics: ['order-created'] })
    await consumer.run({ eachMessage: async ({ message }) => { received.resolve(message) } })

    // Send the shared example through the real producer.
    await publishOrderCreated(producer, { orderId: payload.orderId, payload })

    // Verify the message key and the JSON contract independently of the producer.
    const timeout = setTimeout(() => received.reject(new Error('No order received')), 15000)
    const message = await received.promise.finally(() => clearTimeout(timeout))

    assert.equal(message.key?.toString(), payload.orderId)
    assert.ok(message.value)

    const event = JSON.parse(message.value.toString())

    assert.ok(validate(event), JSON.stringify(validate.errors))
    assert.deepEqual(event, payload)
  } finally {
    await Promise.all([producer.disconnect(), consumer.disconnect()])
  }
})
