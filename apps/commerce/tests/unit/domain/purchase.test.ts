import assert from 'node:assert/strict'
import { it } from 'node:test'
import { generatePurchase, nextPurchaseDelayMs } from '../../../src/domain/purchase.ts'

const stock = (id: string, quantity: number) => ({ product: { id }, quantity })
const customers = ['alice', 'bob']
const highest = () => 1 - Number.EPSILON

it('selects one unit of the first available product at the lower bound', () => {
  // The first product is sold out.
  const inventory = [stock('mouse', 0), stock('monitor', 6), stock('keyboard', 10)]

  // Draw the lowest possible value each time.
  const purchase = generatePurchase(customers, inventory, () => 0)

  // Skip the empty stock and choose the first customer.
  assert.deepEqual(purchase, { customerId: 'alice', items: [{ productId: 'monitor', quantity: 1 }] })
})

it('selects at most three distinct products without changing the inventory', () => {
  // Offer four products with different stock levels.
  const inventory = Object.freeze([stock('a', 7), stock('b', 1), stock('c', 2), stock('d', 20)])

  // Always select the last available product and the largest quantity.
  const purchase = generatePurchase(customers, inventory, highest)

  // Limit each line to five units or the remaining stock.
  assert.deepEqual(purchase, {
    customerId: 'bob',
    items: [
      { productId: 'd', quantity: 5 },
      { productId: 'c', quantity: 2 },
      { productId: 'b', quantity: 1 },
    ],
  })
})

it('keeps buying until the last unit is gone', () => {
  // Leave only one product in stock.
  const inventory = [stock('a', 0), stock('b', 1)]

  // Generate candidates before and after the final sale.
  const last = generatePurchase(customers, inventory, highest)
  const soldOut = generatePurchase(customers, [stock('a', 0), stock('b', 0)])

  // Return a single line, then skip purchases until restocked.
  assert.deepEqual(last?.items, [{ productId: 'b', quantity: 1 }])
  assert.equal(soldOut, null)
})

it('distinguishes a missing customer pool from sold-out inventory', () => {
  // Stock remains but no customer can place an order.
  const inventory = [stock('a', 5)]

  // Try to generate a purchase.
  const generate = () => generatePurchase([], inventory)

  // Report the missing data instead of ending the run.
  assert.throws(generate, /No customers available/)
})

it('draws delays between purchases in milliseconds', () => {
  // Sample both ends and the midpoint of the random range.
  const samples = [0, 0.5, highest()]

  // Generate one delay per sample.
  const delays = samples.map(value => nextPurchaseDelayMs(() => value))

  // Include both boundaries.
  assert.deepEqual(delays, [200, 350, 500])
})
