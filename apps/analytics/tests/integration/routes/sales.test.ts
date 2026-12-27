import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { eq } from 'drizzle-orm'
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
  const updatedAt = new Date('2026-01-01T12:00:00Z')
  const other = { orderCount: 3, revenueCents: 8700, updatedAt }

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

  // Store zero, then replace it with positive totals and a new timestamp.
  const zero = { orderCount: 0, revenueCents: 0, updatedAt }
  await db.insert(sales).values({ simulationId, ...zero })
  const first = await get(simulationId)

  const latest = { orderCount: 2, revenueCents: 8800, updatedAt: new Date('2026-01-01T12:01:00Z') }
  await db.update(sales).set(latest).where(eq(sales.simulationId, simulationId))

  // Both snapshots are ready and the other simulation is unchanged.
  assert.equal(first.statusCode, 200)
  assert.deepEqual(first.json(), {
    simulationId, status: 'ready', sales: { ...zero, updatedAt: updatedAt.toISOString() },
  })

  for (const result of [{ id: simulationId, ...latest }, { id: otherId, ...other }]) {
    const { id, orderCount, revenueCents, updatedAt } = result
    const response = await get(id)

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), {
      simulationId: id, status: 'ready', sales: { orderCount, revenueCents, updatedAt: updatedAt.toISOString() },
    })
  }
})
