import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { DatabaseError } from 'pg'
import { orders, outbox, simulations } from '../../../src/db/schema.ts'
import example from '../../../src/events/order-created.example.json' with { type: 'json' }
import { outboxRepository } from '../../../src/repository/outbox.ts'
import { startPostgres } from '../postgres.ts'

function postgresError(code: string) {
  return (error: unknown) =>
    error instanceof Error && error.cause instanceof DatabaseError && error.cause.code === code
}

test('only unpublished orders remain pending in the outbox', async t => {
  // Migrate an empty database and create two confirmed orders.
  const { client, run } = await startPostgres(t)
  const db = drizzle(client)
  const repository = outboxRepository(db)

  run('migrate')
  run('seed')

  await db.insert(simulations).values({ id: example.simulationId })

  const events = [example, { ...example, orderId: randomUUID() }]

  await db.insert(orders).values(events.map(event => ({
    id: event.orderId,
    simulationId: event.simulationId,
    customerId: 'customer-001',
    requestKey: event.orderId,
    confirmedAt: new Date(event.confirmedAt),
    totalCents: event.totalCents,
  })))

  // Insert the older event last to check that pending reads use creation time.
  const older = { orderId: example.orderId, payload: example, createdAt: new Date(example.confirmedAt) }
  const newer = { orderId: events[1].orderId, payload: events[1] }

  await db.insert(outbox).values(newer)
  await db.insert(outbox).values(older)

  // Expect the stored JSON and database defaults to survive the round trip.
  const pending = await repository.listPending()

  assert.deepEqual(pending.map(row => row.payload), events)
  assert.ok(pending[1].createdAt instanceof Date)
  assert.ok(pending.every(row => row.publishedAt === null))

  await t.test('rejects an unknown order', async () => {
    // Use an ID that does not reference an order.
    const orderId = randomUUID()

    // Attempt to queue the event and expect a foreign key violation.
    const insert = db.insert(outbox).values({ orderId, payload: { ...example, orderId } })

    await assert.rejects(insert.execute(), postgresError('23503'))
  })

  await t.test('rejects a second event for the same order', async () => {
    // Reuse the first order ID.
    const duplicate = db.insert(outbox).values(older)

    // Attempt the duplicate insert and expect a unique violation.
    await assert.rejects(duplicate.execute(), postgresError('23505'))
  })

  // Publish just the first event.
  await repository.markPublished(older.orderId)

  // Keep the published row with its timestamp but exclude it from pending reads.
  assert.deepEqual(await repository.listPending(), [pending[1]])

  const [published] = await db.select().from(outbox).orderBy(outbox.createdAt)

  assert.ok(published.publishedAt instanceof Date)

  // Publishing the remaining event should leave the queue empty.
  await repository.markPublished(newer.orderId)

  assert.deepEqual(await repository.listPending(), [])

  await t.test('reads old events with identical timestamps in bounded order ID batches', async () => {
    // Insert the backlog in arbitrary order with a shared creation time.
    const ids = Array.from({ length: 250 }, () => randomUUID())
    const createdAt = new Date(Date.now() - 90_000)

    await db.insert(orders).values(ids.map(id => ({
      id, simulationId: example.simulationId, customerId: 'customer-001',
      requestKey: id, confirmedAt: createdAt, totalCents: example.totalCents,
    })))

    await db.insert(outbox).values(ids.map(orderId => ({
      orderId, createdAt, payload: { ...example, orderId, confirmedAt: createdAt.toISOString() },
    })))

    // Read from the first pending row after each batch is published.
    const delivered: string[] = []

    for (const size of [100, 100, 50]) {
      const batch = await repository.listPending()

      assert.equal(batch.length, size)

      for (const row of batch) {
        await repository.markPublished(row.orderId)
        delivered.push(row.orderId)
      }
    }

    // Ties must not cause skipped or repeated deliveries.
    assert.deepEqual(delivered, ids.sort())
    assert.deepEqual(await repository.listPending(), [])
  })
})
