import assert from 'node:assert/strict'
import test from 'node:test'
import { graphql } from 'graphql'
import { PurchaseError } from '../../../src/domain/orders.ts'
import type { OrderService } from '../../../src/service/orders.ts'
import type { SimulationService } from '../../../src/service/simulations.ts'
import { commerceSchema } from '../../../src/graphql/schema.ts'

const run = { id: 'run-1', startedAt: new Date('2026-01-01T00:00:00Z'), closedAt: null }
const closed = { ...run, closedAt: new Date('2026-01-01T00:01:00Z') }

async function execute(
  source: string,
  overrides: Partial<SimulationService>,
  customerIds = async (): Promise<string[]> => [],
  orders: OrderService = { purchase: async () => assert.fail('unexpected purchase') },
) {
  const schema = commerceSchema({
    start: async () => run,
    close: async () => undefined,
    find: async () => undefined,
    inventory: async () => [],
    ...overrides,
  }, customerIds, orders)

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

for (const error of [new PurchaseError('Insufficient stock'), new Error('unexpected')]) {
  test('purchase error handling for ' + error.message, async () => {
    // Simulate a rejection or an unexpected storage failure.
    const purchase = async (): Promise<never> => { throw error }

    // Run the mutation with a failing service.
    const result = await execute(buy, {}, undefined, { purchase })

    // Only domain failures receive the public rejection code.
    assert.equal(result.data, null)
    assert.equal(result.errors[0].message, error.message)
    assert.equal(result.errors[0].extensions?.code, error instanceof PurchaseError ? 'PURCHASE_REJECTED' : undefined)
  })
}
