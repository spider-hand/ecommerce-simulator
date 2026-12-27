import { KafkaJS } from '@confluentinc/kafka-javascript'

export function createOrderProducer(broker: string) {
  const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: [broker] } })

  return kafka.producer({ kafkaJS: { acks: -1, allowAutoTopicCreation: false } })
}

export async function publishOrderCreated(
  producer: Pick<KafkaJS.Producer, 'send'>,
  event: { orderId: string; payload: unknown },
) {
  await producer.send({
    topic: 'order-created',
    messages: [{ key: event.orderId, value: JSON.stringify(event.payload) }],
  })
}
