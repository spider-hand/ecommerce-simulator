import assert from 'node:assert/strict'
import test from 'node:test'
import { graphql } from 'graphql'
import { PurchaseError } from '../../../src/domain/orders.ts'
import type { OrderService } from '../../../src/service/orders.ts'
import type { SimulationService } from '../../../src/service/simulations.ts'
import { orderLoaders } from '../../../src/graphql/orders.ts'
import { commerceSchema } from '../../../src/graphql/schema.ts'

const run = { id: 'run-1', startedAt: new Date('2026-01-01T00:00:00Z'), closedAt: null }
const closed = { ...run, closedAt: new Date('2026-01-01T00:01:00Z') }

async function execute(
  source: string,
  overrides: Partial<SimulationService>,
  customerIds = async (): Promise<string[]> => [],
  orders: Partial<OrderService> = {},
) {
  const service = {
    purchase: async () => assert.fail('unexpected purchase'),
    customerNames: async () => assert.fail('unexpected customer names'),
    items: async () => assert.fail('unexpected items'),
    list: async () => assert.fail('unexpected list'),
    find: async () => assert.fail('unexpected find'),
    ...orders,
  }

  const schema = commerceSchema({
    current: async () => undefined,
    restart: async () => undefined,
    start: async () => run,
    close: async () => undefined,
    find: async () => undefined,
    inventory: async () => [],
    ...overrides,
  }, customerIds, service)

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

const buy = `mutation {
  purchase(input: {
    simulationId: "run-1", customerId: "customer-1", requestKey: "key",
    items: [{ productId: "mouse", quantity: 2 }]
  }) { id simulationId customerId confirmedAt totalCents }
}`

test('purchase forwards the input and returns the saved confirmation', async t => {
  // The original customer can differ when the caller reuses a key.
  const order = {
    id: 'order-1', simulationId: run.id, customerId: 'customer-2',
    confirmedAt: run.startedAt, totalCents: 2900,
  }
  const purchase = t.mock.fn(async () => ({ ...order, requestKey: 'key' }))

  // Submit the input through the public schema.
  const result = await execute(buy, {}, undefined, { purchase })

  // Forward all fields once and serialize the actual confirmation.
  assert.equal(purchase.mock.callCount(), 1)
  assert.deepEqual(JSON.parse(JSON.stringify(purchase.mock.calls[0].arguments)), [{
    simulationId: run.id, customerId: 'customer-1', requestKey: 'key',
    items: [{ productId: 'mouse', quantity: 2 }],
  }])
  assert.deepEqual(result.data.purchase, { ...order, confirmedAt: run.startedAt.toISOString() })
})

for (const [error, code] of [
  [new PurchaseError('Insufficient stock', 'INSUFFICIENT_STOCK'), 'INSUFFICIENT_STOCK'],
  [new PurchaseError('Unknown product'), 'PURCHASE_REJECTED'],
  [new Error('unexpected'), undefined],
] as const) {
  test('purchase error handling for ' + error.message, async () => {
    // Simulate a rejection or an unexpected storage failure.
    const purchase = async (): Promise<never> => { throw error }

    // Run the mutation with a failing service.
    const result = await execute(buy, {}, undefined, { purchase })

    // Only domain failures receive the public rejection code.
    assert.equal(result.data, null)
    assert.equal(result.errors[0].message, error.message)
    assert.equal(result.errors[0].extensions?.code, code)
  })
}

test('orders forwards the optional count and scopes every list to its parent', async t => {
  // Provide an empty list for every request.
  const list = t.mock.fn(async (_runId: string, _limit?: number) => [])

  // Request all summaries and two explicit limits without loading details.
  const result = await execute(`{ simulation(id: "run-1") {
    orders { id }
    recent: orders(limit: 20) { id }
    empty: orders(limit: 0) { id }
  } }`, { find: async () => run }, undefined, { list })

  // Preserve zero and distinguish it from an omitted limit.
  assert.deepEqual(list.mock.calls.map(call => call.arguments), [
    [run.id, undefined], [run.id, 20], [run.id, 0],
  ])
  assert.deepEqual(result.data.simulation, { orders: [], recent: [], empty: [] })
})

test('orders rejects a negative limit before reading orders', async t => {
  // Track calls to the order service.
  const list = t.mock.fn(async () => [])

  // Supply a negative count.
  const result = await execute('{ simulation(id: "run-1") { orders(limit: -1) { id } } }',
    { find: async () => run }, undefined, { list })

  // Non-null orders and simulation propagate the error to the root without a database read.
  assert.equal(result.data, null)
  assert.deepEqual(result.errors[0].path, ['simulation', 'orders'])
  assert.equal(result.errors[0].extensions.code, 'BAD_USER_INPUT')
  assert.equal(list.mock.callCount(), 0)
})

const detail = '{ simulation(id: "run-1") { order(id: "order-1") { id items { quantity } } } }'

test('order looks up the requested ID within the parent simulation', async t => {
  // Provide a saved order with one line.
  const find = t.mock.fn(async (_simulationId: string, _id: string) => ({
    id: 'order-1', customerId: 'customer-001', simulationId: run.id, requestKey: 'key',
    confirmedAt: run.startedAt, totalCents: 5800,
  }))
  const items = async () => [{
    orderId: 'order-1', productId: 'mouse', productName: 'Mouse', quantity: 2, unitPriceCents: 2900,
  }]

  // Select an order and its quantity.
  const result = await execute(detail, { find: async () => run }, undefined, { find, items })

  // Verify both keys and the nested response.
  assert.deepEqual(find.mock.calls[0].arguments, [run.id, 'order-1'])
  assert.deepEqual(result.data.simulation.order, { id: 'order-1', items: [{ quantity: 2 }] })
})

test('order reports a missing order in an existing simulation', async () => {
  // Only the simulation exists.
  const find = async () => undefined

  // Request the absent order.
  const result = await execute(detail, { find: async () => run }, undefined, { find })

  // Distinguish the missing order from a missing simulation.
  assert.equal(result.errors[0].extensions.code, 'ORDER_NOT_FOUND')
})

test('orders skips customer and item lookups when only order columns are selected', async () => {
  // The default doubles fail on any additional lookup.
  const list = async () => [{
    id: 'a', simulationId: run.id, customerId: 'one', requestKey: 'key-a',
    confirmedAt: run.startedAt, totalCents: 100,
  }]

  // Select two stored columns.
  const result = await execute('{ simulation(id: "run-1") { orders { id totalCents } } }',
    { find: async () => run }, undefined, { list })

  // Return the order without accessing related tables.
  assert.deepEqual(result, { data: { simulation: { orders: [{ id: 'a', totalCents: 100 }] } } })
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
    query { simulation(id: "run-1") { orders { ...Fields } } }
  `, { find: async () => run }, undefined, { list, customerNames, items })

  // Fetch each relation once and preserve the original order.
  assert.deepEqual(customerNames.mock.calls.map(call => call.arguments), [[['one', 'two']]])
  assert.deepEqual(items.mock.calls.map(call => call.arguments), [[['a', 'b', 'c']]])
  assert.deepEqual(result.data.simulation.orders, [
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
