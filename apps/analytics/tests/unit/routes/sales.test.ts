import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import Fastify from 'fastify'
import type { salesRepository } from '../../../src/repository/sales.ts'
import { salesRoutes } from '../../../src/routes/sales.ts'

function setup(t: TestContext, repository: ReturnType<typeof salesRepository>) {
  const app = Fastify()
  t.after(() => app.close())

  salesRoutes(app, repository)

  return (id: string) => app.inject({ method: 'GET', url: `/simulations/${id}/sales` })
}

test('sales rejects invalid IDs before querying the repository', async t => {
  // Track any unexpected reads.
  const history = t.mock.fn(async () => [])
  const get = setup(t, { history })

  // Request an invalid UUID.
  const response = await get('invalid')

  // Reject the request without querying the database.
  assert.equal(response.statusCode, 400)
  assert.deepEqual(response.json(), { error: 'invalid_simulation_id' })
  assert.equal(history.mock.callCount(), 0)
})

test('sales returns stored zero values and a UTC window end', async t => {
  // Supply a stored second with zero totals.
  const id = randomUUID()
  const windowEnd = new Date('2026-01-01T12:00:00Z')
  const point = { windowEnd, revenueCents: 0, orderCount: 0, cumulativeRevenueCents: 0, cumulativeOrderCount: 0 }
  const history = t.mock.fn(async (_id: string) => [point])
  const get = setup(t, { history })

  // Request sales for this simulation.
  const response = await get(id)

  // Preserve the stored row even though its totals are zero.
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), [{ ...point, windowEnd: windowEnd.toISOString() }])
  assert.deepEqual(history.mock.calls[0].arguments, [id])
})

test('sales reports a failed read without exposing database details', async t => {
  // Simulate an unavailable database.
  const get = setup(t, {
    async history() { throw new Error('private database details') },
  })

  // Request a valid ID.
  const response = await get(randomUUID())

  // Return only the public error code.
  assert.equal(response.statusCode, 503)
  assert.deepEqual(response.json(), { error: 'sales_unavailable' })
})
