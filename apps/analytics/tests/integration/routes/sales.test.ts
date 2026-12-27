import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../../src/app.ts'
import { sales } from '../../../src/db/schema.ts'
import { startPostgres } from '../postgres.ts'

test('sales history isolates runs and recalculates later totals after a correction', async t => {
  // Start without tables to exercise database failure before migration.
  const { client, run } = await startPostgres(t)
  const db = drizzle(client)
  const app = createApp(5173, db)
  t.after(() => app.close())

  const simulationId = randomUUID()
  const otherId = randomUUID()
  const first = new Date('2026-01-01T12:00:01Z')
  const latest = new Date('2026-01-01T12:00:03Z')

  function get(id: string) {
    return app.inject({ method: 'GET', url: `/simulations/${id}/sales` })
  }

  // Query before migration, then seed only the other simulation.
  const unavailable = await get(simulationId)
  run('migrate')
  await db.insert(sales).values({ simulationId: otherId, windowEnd: first, orderCount: 3, revenueCents: 8700 })

  // A missing table is a failure, while a missing history is an empty array.
  assert.equal(unavailable.statusCode, 503)
  assert.deepEqual(unavailable.json(), { error: 'sales_unavailable' })

  const empty = await get(simulationId)
  assert.equal(empty.statusCode, 200)
  assert.deepEqual(empty.json(), [])

  // Insert seconds out of order with a gap. Only stored seconds should appear.
  await db.insert(sales).values([
    { simulationId, windowEnd: latest, orderCount: 1, revenueCents: 4500 },
    { simulationId, windowEnd: first, orderCount: 2, revenueCents: 7800 },
  ])

  const history = await get(simulationId)
  assert.equal(history.statusCode, 200)
  assert.deepEqual(history.json(), [
    { windowEnd: first.toISOString(), orderCount: 2, revenueCents: 7800, cumulativeOrderCount: 2, cumulativeRevenueCents: 7800 },
    { windowEnd: latest.toISOString(), orderCount: 1, revenueCents: 4500, cumulativeOrderCount: 3, cumulativeRevenueCents: 12300 },
  ])

  // Correct the first second. The later second keeps its own counts and amounts.
  await db.update(sales).set({ orderCount: 3, revenueCents: 9800 })
    .where(and(eq(sales.simulationId, simulationId), eq(sales.windowEnd, first)))

  // Both cumulative values change only in this run.
  assert.deepEqual((await get(simulationId)).json(), [
    { windowEnd: first.toISOString(), orderCount: 3, revenueCents: 9800, cumulativeOrderCount: 3, cumulativeRevenueCents: 9800 },
    { windowEnd: latest.toISOString(), orderCount: 1, revenueCents: 4500, cumulativeOrderCount: 4, cumulativeRevenueCents: 14300 },
  ])
  assert.deepEqual((await get(otherId)).json(), [
    { windowEnd: first.toISOString(), orderCount: 3, revenueCents: 8700, cumulativeOrderCount: 3, cumulativeRevenueCents: 8700 },
  ])
})
