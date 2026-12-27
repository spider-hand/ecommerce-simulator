import { KafkaJS } from '@confluentinc/kafka-javascript'

export function createOrderProducer(broker: string) {
  const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: [broker] } })

  // Bound in-flight work during shutdown. The relay retries pending rows.
  return kafka.producer({
    kafkaJS: { acks: -1, allowAutoTopicCreation: false, retry: { retries: 0 } },
    'socket.connection.setup.timeout.ms': 3000,
    'delivery.timeout.ms': 5000,
  })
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
