import assert from 'node:assert/strict'
import test from 'node:test'
import { graphql } from 'graphql'
import type { OrderService } from '../../../src/service/orders.ts'
import type { SimulationService } from '../../../src/service/simulations.ts'
import { orderLoaders } from '../../../src/graphql/orders.ts'
import { commerceSchema } from '../../../src/graphql/schema.ts'

const run = { id: 'run-1', startedAt: new Date('2026-01-01T00:00:00Z'), closedAt: null }

async function execute(
  source: string,
  overrides: Partial<SimulationService>,
  orders: Partial<OrderService> = {},
) {
  const service = {
    purchase: async () => assert.fail('unexpected purchase'),
    customerNames: async () => assert.fail('unexpected customer names'),
    items: async () => assert.fail('unexpected items'),
    list: async () => assert.fail('unexpected list'),
    ...orders,
  }

  const schema = commerceSchema({
    current: async () => undefined,
    restart: async () => undefined,
    start: async () => run,
    inventory: async () => [],
    ...overrides,
  }, service)

  const result = await graphql({ schema, source, contextValue: { loaders: orderLoaders(service) } })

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

test('orders forwards the optional count and scopes every list to its parent', async t => {
  // Provide an empty list for every request.
  const list = t.mock.fn(async (_runId: string, _limit?: number) => [])

  // Request all summaries and two explicit limits without loading details.
  const result = await execute(`{ currentSimulation {
    orders { id }
    recent: orders(limit: 20) { id }
    empty: orders(limit: 0) { id }
  } }`, { current: async () => run }, { list })

  // Preserve zero and distinguish it from an omitted limit.
  assert.deepEqual(list.mock.calls.map(call => call.arguments), [
    [run.id, undefined], [run.id, 20], [run.id, 0],
  ])
  assert.deepEqual(result.data.currentSimulation, { orders: [], recent: [], empty: [] })
})

test('orders rejects a negative limit before reading orders', async t => {
  // Track calls to the order service.
  const list = t.mock.fn(async () => [])

  // Supply a negative count.
  const result = await execute('{ currentSimulation { orders(limit: -1) { id } } }',
    { current: async () => run }, { list })

  // Non-null orders propagate the error to the nullable current run without a database read.
  assert.deepEqual(result.data, { currentSimulation: null })
  assert.deepEqual(result.errors[0].path, ['currentSimulation', 'orders'])
  assert.equal(result.errors[0].extensions.code, 'BAD_USER_INPUT')
  assert.equal(list.mock.callCount(), 0)
})

test('orders skips customer and item lookups when only order columns are selected', async () => {
  // The default doubles fail on any additional lookup.
  const list = async () => [{
    id: 'a', simulationId: run.id, customerId: 'one', requestKey: 'key-a',
    confirmedAt: run.startedAt, totalCents: 100,
  }]

  // Select two stored columns.
  const result = await execute('{ currentSimulation { orders { id totalCents } } }',
    { current: async () => run }, { list })

  // Return the order without accessing related tables.
  assert.deepEqual(result, { data: { currentSimulation: { orders: [{ id: 'a', totalCents: 100 }] } } })
})

test('Order batches related fields and matches unordered rows to their parents', async t => {
  // Two orders share a customer. Storage returns rows in a different order.
  const header = { simulationId: run.id, confirmedAt: run.startedAt, totalCents: 100 }
  const list = async () => [
    { ...header, id: 'a', requestKey: 'key-a', customerId: 'one' },
    { ...header, id: 'b', requestKey: 'key-b', customerId: 'two' },
    { ...header, id: 'c', requestKey: 'key-c', customerId: 'one' },
  ]
  const customerNames = t.mock.fn(async (_ids: readonly string[]) => [
    { id: 'two', name: 'Bo' }, { id: 'one', name: 'Ari' },
  ])
  const items = t.mock.fn(async (_ids: readonly string[]) => ['c', 'a', 'b'].map(orderId => ({
    orderId, productId: 'product-' + orderId, productName: 'Product', quantity: 1, unitPriceCents: 100,
  })))

  // Use a fragment shared by any field returning Order.
  const result = await execute(`
    fragment Fields on Order { customerName items { productId } }
    query { currentSimulation { orders { ...Fields } } }
  `, { current: async () => run }, { list, customerNames, items })

  // Fetch each relation once and preserve the original order.
  assert.deepEqual(customerNames.mock.calls.map(call => call.arguments), [[['one', 'two']]])
  assert.deepEqual(items.mock.calls.map(call => call.arguments), [[['a', 'b', 'c']]])
  assert.deepEqual(result.data.currentSimulation.orders, [
    { customerName: 'Ari', items: [{ productId: 'product-a' }] },
    { customerName: 'Bo', items: [{ productId: 'product-b' }] },
    { customerName: 'Ari', items: [{ productId: 'product-c' }] },
  ])
})

test('currentSimulation is nullable and never starts a run', async () => {
  // Keep Start unavailable so a read cannot create a new simulation.
  const start = async () => assert.fail('unexpected start')
  const query = '{ currentSimulation { id } }'

  // Query before and after an active run exists.
  const empty = await execute(query, { start })
  const active = await execute(query, { start, current: async () => run })

  // Only the existing run is returned.
  assert.equal(empty.data.currentSimulation, null)
  assert.deepEqual(active.data.currentSimulation, { id: run.id })
})

test('restart targets the requested run and rejects a stale ID', async () => {
  // Only the first request can replace the active run.
  const restart = async (id: string) => id === 'previous' ? run : undefined
  const request = (id: string) => execute(`mutation { restartSimulation(simulationId: "${id}") { id } }`, { restart })

  // Send a valid ID and an outdated ID.
  const result = await request('previous')
  const stale = await request('stale')

  // The stale request must not fall back to Start.
  assert.deepEqual(result.data.restartSimulation, { id: run.id })
  assert.equal(stale.errors[0].extensions.code, 'SIMULATION_NOT_FOUND')
})
