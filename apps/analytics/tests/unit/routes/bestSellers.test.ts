import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import Fastify from 'fastify'
import type { productSalesRepository } from '../../../src/repository/productSales.ts'
import { bestSellersRoutes } from '../../../src/routes/bestSellers.ts'

function setup(t: TestContext, repository: ReturnType<typeof productSalesRepository>) {
  const app = Fastify()
  t.after(() => app.close())

  bestSellersRoutes(app, repository)

  return (id: string) => app.inject({ method: 'GET', url: `/simulations/${id}/best-sellers` })
}

test('best-sellers rejects invalid IDs before querying the repository', async t => {
  // Use real Fastify validation and mock only the repository read.
  const bestSellers = t.mock.fn(async () => [])
  const get = setup(t, { bestSellers })

  // Request an invalid UUID.
  const response = await get('invalid')

  // Reject the request without querying the database.
  const error = response.json()

  assert.equal(response.statusCode, 400)
  assert.equal(error.statusCode, 400)
  assert.equal(error.code, 'FST_ERR_VALIDATION')
  assert.equal(error.error, 'Bad Request')
  assert.match(error.message, /simulationId/)
  assert.equal(bestSellers.mock.callCount(), 0)
})

test('best sellers returns the requested ranking', async t => {
  // Supply a populated ranking.
  const id = randomUUID()
  const items = [{ productId: 'hub', quantity: 4 }]
  const bestSellers = t.mock.fn(async (_id: string) => items)
  const get = setup(t, { bestSellers })

  // Request the current ranking.
  const response = await get(id)

  // Return the array for this simulation directly.
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), items)
  assert.deepEqual(bestSellers.mock.calls[0].arguments, [id])
})

test('best-sellers reports a failed read without exposing database details', async t => {
  // Simulate an unavailable database.
  const get = setup(t, {
    async bestSellers() { throw new Error('private database details') },
  })

  // Request a valid ID.
  const response = await get(randomUUID())

  // Return only the public error code.
  assert.equal(response.statusCode, 503)
  assert.deepEqual(response.json(), { error: 'best_sellers_unavailable' })
})
