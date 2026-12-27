import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { productSales } from '../../../src/db/schema.ts'
import { productSalesRepository } from '../../../src/repository/productSales.ts'
import { startPostgres } from '../postgres.ts'

test('best sellers reflect only the latest window of each simulation', async t => {
  // Store each simulation’s complete ranking in a single JSON object.
  const { client, run } = await startPostgres(t)
  run('migrate')

  const db = drizzle(client)
  const repository = productSalesRepository(db)
  const id = randomUUID()
  const other = randomUUID()
  const first = new Date('2026-01-01T12:00:15Z')
  const latest = new Date('2026-01-01T12:00:16Z')

  // Start with two runs sharing product IDs and a tie in the first run.
  assert.deepEqual(await repository.bestSellers(id), [])

  await db.insert(productSales).values([
    { simulationId: id, windowEnd: first, ranking: { hub: 4, mouse: 1, cable: 1 } },
    { simulationId: other, windowEnd: first, ranking: { hub: 2 } },
  ])

  // Rank by units sold, breaking ties by product ID.
  assert.deepEqual(await repository.bestSellers(id), [
    { productId: 'hub', quantity: 4, windowEnd: first },
    { productId: 'cable', quantity: 1, windowEnd: first },
    { productId: 'mouse', quantity: 1, windowEnd: first },
  ])

  // Replace the whole ranking for one run. The mouse has left the window.
  await db.update(productSales)
    .set({ windowEnd: latest, ranking: { hub: 2, cable: 5 } })
    .where(eq(productSales.simulationId, id))

  // The cable now leads and the other simulation keeps its earlier result.
  assert.deepEqual(await repository.bestSellers(id), [
    { productId: 'cable', quantity: 5, windowEnd: latest },
    { productId: 'hub', quantity: 2, windowEnd: latest },
  ])
  assert.deepEqual(await repository.bestSellers(other), [
    { productId: 'hub', quantity: 2, windowEnd: first },
  ])
})
