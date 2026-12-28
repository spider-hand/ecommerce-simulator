import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../../src/app.ts'
import { productSales, sales } from '../../../src/db/schema.ts'
import { startPostgres } from '../postgres.ts'

test('best sellers reflect only the latest window of each simulation', async t => {
  // Store each simulation’s complete ranking in a single JSON object.
  const { client, run } = await startPostgres(t)
  run('migrate')

  const db = drizzle(client)
  const app = createApp(5173, db)
  t.after(() => app.close())

  async function get(simulationId: string) {
    const response = await app.inject({ method: 'GET', url: `/simulations/${simulationId}/best-sellers` })
    assert.equal(response.statusCode, 200)

    return response.json()
  }

  const id = randomUUID()
  const other = randomUUID()
  const first = new Date('2026-01-01T12:00:15Z')
  const latest = new Date('2026-01-01T12:00:16Z')

  // Start with two runs sharing product IDs and a tie in the first run.
  assert.deepEqual(await get(id), [])

  await db.insert(productSales).values([
    { simulationId: id, windowEnd: first, ranking: { hub: 4, mouse: 1, cable: 1 } },
    { simulationId: other, windowEnd: first, ranking: { hub: 2 } },
  ])

  // Rank by units sold, breaking ties by product ID.
  assert.deepEqual(await get(id), [
    { productId: 'hub', quantity: 4 },
    { productId: 'cable', quantity: 1 },
    { productId: 'mouse', quantity: 1 },
  ])

  // Replace the whole ranking for one run. The mouse has left the window.
  await db.update(productSales)
    .set({ windowEnd: latest, ranking: { hub: 2, cable: 5 } })
    .where(eq(productSales.simulationId, id))

  // The cable now leads and the other simulation keeps its earlier result.
  assert.deepEqual(await get(id), [
    { productId: 'cable', quantity: 5 },
    { productId: 'hub', quantity: 2 },
  ])
  assert.deepEqual(await get(other), [
    { productId: 'hub', quantity: 2 },
  ])

  // Expire the final products without removing the run's sales history.
  await db.insert(sales).values({ simulationId: id, windowEnd: first, orderCount: 1, revenueCents: 500 })
  await db.update(productSales).set({ ranking: {}, windowEnd: new Date('2026-01-01T12:00:26Z') })
    .where(eq(productSales.simulationId, id))

  assert.deepEqual(await get(id), [])

  const history = await app.inject({ method: 'GET', url: `/simulations/${id}/revenue-by-second?limit=60` })
  assert.equal(history.json()[0].revenueCents, 500)
})
