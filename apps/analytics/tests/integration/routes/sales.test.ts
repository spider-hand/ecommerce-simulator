import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../../src/app.ts'
import { sales } from '../../../src/db/schema.ts'
import { startPostgres } from '../postgres.ts'

test('the sales API reads only the requested simulation without Commerce', async t => {
  // Start Analytics with its own database and no sales table yet.
  const { client, run } = await startPostgres(t)
  const db = drizzle(client)
  const app = createApp(5173, db)
  t.after(() => app.close())

  const simulationId = randomUUID()
  const otherId = randomUUID()
  const windowEnd = new Date('2026-01-01T12:00:00Z')
  const other = { orderCount: 3, revenueCents: 8700, windowEnd }

  function get(id: string) {
    return app.inject({ method: 'GET', url: `/simulations/${id}/sales` })
  }

  // Query before migration, then seed sales for another simulation only.
  const unavailable = await get(simulationId)
  run('migrate')
  await db.insert(sales).values({ simulationId: otherId, ...other })

  // A failed query differs from an absent result, even when another run has sales.
  assert.equal(unavailable.statusCode, 503)
  assert.deepEqual(unavailable.json(), { error: 'sales_unavailable' })

  const pending = await get(simulationId)
  assert.equal(pending.statusCode, 200)
  assert.deepEqual(pending.json(), { simulationId, status: 'pending', sales: null })

  // A stored zero is ready even before any positive revenue arrives.
  await db.insert(sales).values({ simulationId, orderCount: 0, revenueCents: 0, windowEnd })

  async function assertSummary(id: string, orderCount: number, revenueCents: number, end: Date) {
    const response = await get(id)

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), {
      simulationId: id, status: 'ready', sales: { orderCount, revenueCents, updatedAt: end.toISOString() },
    })
  }

  await assertSummary(simulationId, 0, 0, windowEnd)

  // Store two nonempty seconds, then correct the earlier one.
  const first = new Date('2026-01-01T12:00:01Z')
  const latest = new Date('2026-01-01T12:00:02Z')

  await db.insert(sales).values([
    { simulationId, windowEnd: first, orderCount: 2, revenueCents: 7800 },
    { simulationId, windowEnd: latest, orderCount: 1, revenueCents: 4500 },
  ])
  await assertSummary(simulationId, 3, 12300, latest)

  await db.update(sales).set({ orderCount: 3, revenueCents: 9800 })
    .where(and(eq(sales.simulationId, simulationId), eq(sales.windowEnd, first)))

  // The correction changes both totals but keeps the latest end and the other run intact.
  await assertSummary(simulationId, 4, 14300, latest)
  await assertSummary(otherId, other.orderCount, other.revenueCents, windowEnd)
})
