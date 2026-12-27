import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import Fastify from 'fastify'
import type { Sales } from '../../../src/repository/sales.ts'
import { salesRoutes } from '../../../src/routes/sales.ts'

function setup(t: TestContext, find: (id: string) => Promise<Sales | undefined>) {
  const app = Fastify()
  t.after(() => app.close())

  salesRoutes(app, { find })

  return (id: string) => app.inject({ method: 'GET', url: `/simulations/${id}/sales` })
}

test('invalid IDs are rejected before querying sales', async t => {
  // Track any unexpected repository access.
  const find = t.mock.fn(async () => undefined)
  const get = setup(t, find)

  // Request an invalid UUID.
  const response = await get('invalid')

  // Expect a client error with no database call.
  assert.equal(response.statusCode, 400)
  assert.deepEqual(response.json(), { error: 'invalid_simulation_id' })
  assert.equal(find.mock.callCount(), 0)
})

test('a missing result is pending', async t => {
  // Simulate a run without a sales snapshot.
  const simulationId = randomUUID()
  const get = setup(t, async () => undefined)

  // Request the summary.
  const response = await get(simulationId)

  // Expect an explicit waiting state.
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { simulationId, status: 'pending', sales: null })
})

test('a stored zero is ready', async t => {
  // Return zero totals for the requested ID.
  const simulationId = randomUUID()
  const updatedAt = new Date('2026-01-01T12:00:00Z')
  const get = setup(t, async id => {
    assert.equal(id, simulationId)

    return { simulationId, orderCount: 0, revenueCents: 0, updatedAt }
  })

  // Request the summary.
  const response = await get(simulationId)

  // Expect a complete result with a UTC timestamp.
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), {
    simulationId,
    status: 'ready',
    sales: { orderCount: 0, revenueCents: 0, updatedAt: updatedAt.toISOString() },
  })
})

test('a failed read is unavailable', async t => {
  // Simulate a repository failure.
  const get = setup(t, async () => { throw new Error('private database details') })

  // Request a valid ID.
  const response = await get(randomUUID())

  // Expect an error without exposing the database message.
  assert.equal(response.statusCode, 503)
  assert.deepEqual(response.json(), { error: 'sales_unavailable' })
})
