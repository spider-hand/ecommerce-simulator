import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { OrderRequest } from '../../../src/domain/orders.ts'
import { startStore } from '../../../src/service/store.ts'

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const run = { id: 'first', startedAt: new Date(), closedAt: null }
  const product = { id: 'mouse', name: 'Mouse', initialQuantity: 200, iconPath: '/mouse', unitPriceCents: 100 }
  const stock = { product, quantity: 0 }
  const current = t.mock.fn(async (): Promise<typeof run | undefined> => run)
  const restock = t.mock.fn(async () => { stock.quantity = 200 })
  const purchase = t.mock.fn(async (input: OrderRequest) => ({
    ...input, id: 'order', confirmedAt: new Date(), totalCents: 100,
  }))
  const onError = t.mock.fn()

  const stop = startStore(
    { current, restock, inventory: async () => [stock] },
    async () => ['customer'],
    purchase,
    onError,
  )

  async function advance(ms: number) {
    t.mock.timers.tick(ms)
    await setImmediate()
  }

  return { run, current, stock, purchase, restock, onError, stop, advance }
}

test('waits for Start and keeps polling through a sellout and Restart', async t => {
  // Start idle and return an empty store on the next tick.
  const { current, run, purchase, restock, stop, advance } = setup(t)
  current.mock.mockImplementationOnce(async () => undefined)
  t.after(stop)

  // No purchases can be made before the first stock check.
  await advance(500)
  await advance(4499)
  assert.equal(purchase.mock.callCount(), 0)
  assert.equal(restock.mock.callCount(), 0)

  // Restock at five seconds and switch IDs after the first sale.
  await advance(1)
  await advance(500)
  current.mock.mockImplementation(async () => ({ ...run, id: 'next' }))
  await advance(500)

  // Both runs use the same worker and each sale has its own key.
  const requests = purchase.mock.calls.map(call => call.arguments[0])
  assert.deepEqual(requests.map(request => request.simulationId), ['first', 'next'])
  assert.notEqual(requests[0].requestKey, requests[1].requestKey)
  assert.equal(restock.mock.callCount(), 1)
})

test('recovers from a failed poll and drains in-flight work on shutdown', async t => {
  // Fail one lookup, then block the next purchase.
  const { stock, current, purchase, restock, onError, stop, advance } = setup(t)
  stock.quantity = 200
  current.mock.mockImplementationOnce(async () => { throw Error('offline') })
  const pending = Promise.withResolvers<void>()
  purchase.mock.mockImplementationOnce(async () => {
    await pending.promise
    throw Error('closed')
  })

  // A slow purchase must not overlap another purchase.
  await advance(500)
  await advance(500)
  await advance(5000)
  assert.equal(onError.mock.callCount(), 1)
  assert.equal(purchase.mock.callCount(), 1)

  // Shutdown waits for the pending purchase and cancels both timers.
  const stopped = stop()
  pending.resolve()
  await stopped
  await advance(10000)
  assert.equal(onError.mock.callCount(), 2)
  assert.equal(current.mock.callCount(), 2)
  assert.equal(restock.mock.callCount(), 1)
})
