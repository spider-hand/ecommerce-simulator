import type { KafkaJS } from '@confluentinc/kafka-javascript'
import type { outboxRepository } from '../repository/outbox.ts'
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

  async function poll() {
    try {
      const events = await outbox.listPending()

      for (const event of events) {
        if (stopped) return

        // Only a successfully connected producer can be reused across polls.
        if (!producer) {
          const client = createProducer()

          await client.connect()
          producer = client

          if (stopped) return
        }

        await publishOrderCreated(producer, event)
        await outbox.markPublished(event.orderId)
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
