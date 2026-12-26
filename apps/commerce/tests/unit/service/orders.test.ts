import assert from 'node:assert/strict'
import test from 'node:test'
import { orderService } from '../../../src/service/orders.ts'

const reads = {
  customerNames: async () => assert.fail('unexpected customer names'),
  items: async () => assert.fail('unexpected items'),
  list: async () => assert.fail('unexpected list'),
  find: async () => assert.fail('unexpected find'),
}

const item = { productId: 'mouse', quantity: 2 }
const request = {
  simulationId: 'run-1',
  customerId: 'customer-001',
  requestKey: 'purchase-1',
  items: [item, { productId: 'keyboard', quantity: 1 }],
}

test('purchase commits a valid order once', async t => {
  // Supply the confirmation returned by the repository.
  const order = { ...request, id: 'order-1', confirmedAt: new Date(), totalCents: 11700 }
  const commit = t.mock.fn(async () => order)

  // Submit both products together.
  const result = await orderService({ ...reads, commit }).purchase(request)

  // Return the original confirmation for a single transaction.
  assert.equal(result, order)
  assert.equal(commit.mock.callCount(), 1)
  assert.deepEqual(commit.mock.calls[0].arguments, [request])
})

test('purchase rejects a blank key', async t => {
  // Track whether a keyless request reaches storage.
  const commit = t.mock.fn(async (): Promise<never> => assert.fail('unexpected commit'))

  // Submit a whitespace-only key.
  const result = orderService({ ...reads, commit }).purchase({ ...request, requestKey: ' ' })

  // Reject before starting the transaction.
  await assert.rejects(result, /Missing request key/)
  assert.equal(commit.mock.callCount(), 0)
})
