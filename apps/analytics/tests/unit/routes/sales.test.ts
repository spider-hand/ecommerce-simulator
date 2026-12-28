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

  return (id: string, query = '?limit=60') =>
    app.inject({ method: 'GET', url: `/simulations/${id}/revenue-by-second${query}` })
}

test('sales rejects invalid IDs before querying the repository', async t => {
  // Use real Fastify validation and mock only the repository read.
  const history = t.mock.fn(async () => [])
  const get = setup(t, { history })

  // Request an invalid UUID.
  const response = await get('invalid')

  // Reject the request without querying the database.
  const error = response.json()

  assert.equal(response.statusCode, 400)
  assert.equal(error.statusCode, 400)
  assert.equal(error.code, 'FST_ERR_VALIDATION')
  assert.equal(error.error, 'Bad Request')
  assert.match(error.message, /simulationId/)
  assert.equal(history.mock.callCount(), 0)
})

for (const limit of ['1', '60', '1e1', '01']) {
  test(`sales accepts limit ${limit} and returns stored zero values with UTC window ends`, async t => {
    // Supply a stored second with zero totals.
    const id = randomUUID()
    const windowEnd = new Date('2026-01-01T12:00:00Z')
    const point = { windowEnd, revenueCents: 0 }
    const history = t.mock.fn(async (_id: string, _limit: number) => [point])
    const get = setup(t, { history })

    // Request sales for this simulation.
    const response = await get(id, `?limit=${limit}`)

    // Preserve the stored row even though its totals are zero.
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), [{ ...point, windowEnd: windowEnd.toISOString() }])
    assert.deepEqual(history.mock.calls[0].arguments, [id, Number(limit)])
  })
}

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

test('revenue requires a single integer limit from 1 to 60', async t => {
  // Track reads for a valid simulation.
  const history = t.mock.fn(async () => [])
  const get = setup(t, { history })

  // Try missing, repeated and invalid limits.
  for (const query of ['', '?limit=1&limit=2', '?limit=0', '?limit=-1', '?limit=1.5', '?limit=61', '?limit=abc']) {
    const response = await get(randomUUID(), query)

    // Reject the request before reaching PostgreSQL.
    assert.equal(response.statusCode, 400)
    assert.equal(response.json().code, 'FST_ERR_VALIDATION')
  }

  assert.equal(history.mock.callCount(), 0)
})
