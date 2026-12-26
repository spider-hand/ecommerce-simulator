import assert from 'node:assert/strict'
import test from 'node:test'
import { orderService } from '../../../src/service/orders.ts'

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
  const result = await orderService({ commit }).purchase(request)

  // Return the original confirmation for a single transaction.
  assert.equal(result, order)
  assert.equal(commit.mock.callCount(), 1)
  assert.deepEqual(commit.mock.calls[0].arguments, [request])
})

for (const [name, input, reason] of [
  ['blank key', { ...request, requestKey: ' ' }, /Missing request key/],
  ['empty order', { ...request, items: [] }, /Empty order/],
  ['duplicate product', { ...request, items: [item, item] }, /Duplicate product/],
  ...[0, -1, 1.5, NaN, Infinity].map(quantity => [
    `quantity ${quantity}`, { ...request, items: [{ ...item, quantity }] }, /Invalid quantity/,
  ] as const),
] as const) {
  test(`purchase rejects ${name}`, async t => {
    // Track whether invalid input reaches the repository.
    const commit = t.mock.fn(async (): Promise<never> => assert.fail('unexpected commit'))

    // Submit the invalid request.
    const result = orderService({ commit }).purchase(input)

    // Reject it before opening a transaction.
    await assert.rejects(result, reason)
    assert.equal(commit.mock.callCount(), 0)
  })
}
