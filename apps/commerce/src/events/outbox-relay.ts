import type { KafkaJS } from '@confluentinc/kafka-javascript'
import { OUTBOX_BATCH_SIZE, type outboxRepository } from '../repository/outbox.ts'
import { publishOrderCreated } from './order-producer.ts'

const POLL_INTERVAL_MS = 1000

type Producer = Pick<KafkaJS.Producer, 'connect' | 'send' | 'disconnect'>

export function startOutboxRelay(
  outbox: ReturnType<typeof outboxRepository>,
  createProducer: () => Producer,
  onError: (error: unknown) => void,
) {
  let producer: Producer | undefined
  let timer: NodeJS.Timeout | undefined
  let stopped = false

  async function connectProducer() {
    const client = createProducer()

    await client.connect()

    return client
  }

  async function poll() {
    try {
      while (!stopped) {
        const events = await outbox.listPending()

        for (const event of events) {
          if (stopped) return

          producer ??= await connectProducer()

          if (stopped) return

          await publishOrderCreated(producer, event)
          await outbox.markPublished(event.orderId)
        }

        if (events.length < OUTBOX_BATCH_SIZE) break
      }
    } catch (error) {
      // Leave this row and all later rows pending for the next poll.
      onError(error)
    }

    if (!stopped) {
      timer = setTimeout(() => {
        current = poll()
      }, POLL_INTERVAL_MS)
    }
  }

  let current = poll()

  return async function stop() {
    stopped = true
    clearTimeout(timer)

    await current
    await producer?.disconnect()
  }
}
