import assert from 'node:assert/strict'
import test from 'node:test'
import { orderQuantities } from '../../../src/domain/orders.ts'

const item = { productId: 'mouse', quantity: 2 }

test('new orders associate each quantity with its product', () => {
  // Prepare two distinct products.
  const items = [item, { productId: 'keyboard', quantity: 1 }]

  // Index the requested quantities.
  const quantities = orderQuantities(items)

  // Lookup works independently of the inventory lock order.
  assert.equal(quantities.get('keyboard'), 1)
  assert.equal(quantities.get('mouse'), 2)
})

for (const [name, items, reason] of [
  ['empty order', [], /Empty order/],
  ['duplicate product', [item, item], /Duplicate product/],
  ...[0, -1, 1.5, NaN, Infinity].map(quantity => [
    `quantity ${quantity}`, [{ ...item, quantity }], /Invalid quantity/,
  ] as const),
] as const) {
  test(`rejects ${name} on a new order`, () => {
    // Use the invalid lines from this case.
    const input = items

    // Attempt to index the quantities.
    const validate = () => orderQuantities(input)

    // Reject the entire order.
    assert.throws(validate, reason)
  })
}
