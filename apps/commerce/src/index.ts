import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { createApp } from './app.ts'
import { databaseConfig } from './db/connection.ts'
import { createOrderProducer } from './events/order-producer.ts'
import { startOutboxRelay } from './events/outbox-relay.ts'
import { outboxRepository } from './repository/outbox.ts'

const pool = new Pool(databaseConfig())
const db = drizzle(pool)
const app = createApp(Number(process.env.WEB_PORT ?? 5173), db)
const broker = process.env.KAFKA_BROKER ?? '127.0.0.1:' + (process.env.KAFKA_PORT ?? 9092)

let stopRelay: (() => Promise<void>) | undefined

app.addHook('onClose', async () => {
  try {
    await stopRelay?.()
  } finally {
    await pool.end()
  }
})

const address = await app.listen({ host: process.env.LISTEN_HOST, port: Number(process.env.COMMERCE_PORT ?? 4000) })

console.log('Commerce listening at ' + address)

stopRelay = startOutboxRelay(
  outboxRepository(db),
  () => createOrderProducer(broker),
  error => console.error('Outbox delivery failed', error),
)

process.once('SIGINT', () => app.close())
process.once('SIGTERM', () => app.close())
