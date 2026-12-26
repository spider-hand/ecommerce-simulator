import assert from 'node:assert/strict'
import test from 'node:test'
import { graphql } from 'graphql'
import type { SimulationService } from '../../../src/service/simulations.ts'
import { commerceSchema } from '../../../src/graphql/schema.ts'

const run = { id: 'run-1', startedAt: new Date('2026-01-01T00:00:00Z'), closedAt: null }
const closed = { ...run, closedAt: new Date('2026-01-01T00:01:00Z') }

async function execute(
  source: string,
  overrides: Partial<SimulationService>,
  customerIds = async (): Promise<string[]> => [],
) {
  const schema = commerceSchema({
    start: async () => run,
    close: async () => undefined,
    find: async () => undefined,
    inventory: async () => [],
    ...overrides,
  }, customerIds)

  const result = await graphql({ schema, source })

  // Compare the JSON shape seen by clients, independent of GraphQL object prototypes.
  return JSON.parse(JSON.stringify(result))
}

test('start returns the open run and resolves stock for its ID', async t => {
  // Simulate an existing run with one product left in stock.
  const start = t.mock.fn(async () => run)
  const product = { id: 'a', name: 'A', iconPath: '/a', initialQuantity: 10, unitPriceCents: 100 }
  const inventory = t.mock.fn(async (_id: string) => [{ product, quantity: 1 }])

  // Select status, timestamps and inventory in one mutation.
  const result = await execute(`mutation {
    startSimulation { id startedAt closedAt intakeStatus inventory { quantity product { id } } }
  }`, { start, inventory })

  // Expect the original timestamp in UTC and stock from this run only.
  assert.equal(start.mock.callCount(), 1)
  assert.deepEqual(inventory.mock.calls[0].arguments, [run.id])
  assert.deepEqual(result, {
    data: { startSimulation: {
      ...run, startedAt: run.startedAt.toISOString(), intakeStatus: 'OPEN',
      inventory: [{ quantity: 1, product: { id: 'a' } }],
    } },
  })
})

test('simulation and customerIds resolve independently of stock', async t => {
  // Provide a known run, customer list and a spy for the unselected field.
  const find = t.mock.fn(async (_id: string) => run)
  const inventory = t.mock.fn(async () => [])
  const customerIds = async () => ['customer-1']

  // Query only the run ID and customer pool.
  const result = await execute('{ simulation(id: "run-1") { id } customerIds }', {
    find, inventory,
  }, customerIds)

  // Expect the requested data without a stock query.
  assert.deepEqual(find.mock.calls[0].arguments, [run.id])
  assert.equal(inventory.mock.callCount(), 0)
  assert.deepEqual(result.data?.customerIds, ['customer-1'])
  assert.deepEqual(result.data?.simulation, { id: run.id })
})

test('close forwards the requested ID and exposes the stored end time', async t => {
  // The service returns a closed run.
  const close = t.mock.fn(async (_id: string) => closed)

  // Request the public status and timestamp.
  const result = await execute(`mutation {
    closeSimulation(simulationId: "run-1") { intakeStatus closedAt }
  }`, { close })

  // Expect the requested ID and the UTC closing time.
  assert.deepEqual(close.mock.calls[0].arguments, [run.id])
  assert.deepEqual(result.data.closeSimulation, {
    intakeStatus: 'CLOSED', closedAt: closed.closedAt.toISOString(),
  })
})

for (const source of [
  '{ simulation(id: "missing") { inventory { quantity } } }',
  'mutation { closeSimulation(simulationId: "missing") { id } }',
]) {
  test('unknown ID in ' + source, async () => {
    // The default store doubles return no matching record.
    const overrides = { find: async () => undefined, close: async () => undefined }

    // Request a missing simulation.
    const result = await execute(source, overrides)

    // Expect a stable error code rather than an empty success.
    assert.equal(result.errors?.[0].extensions.code, 'SIMULATION_NOT_FOUND')
  })
}
