import assert from 'node:assert/strict'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../../src/app.ts'
import { orderRepository } from '../../../src/repository/orders.ts'
import { orderService } from '../../../src/service/orders.ts'
import { simulationRepository } from '../../../src/repository/simulations.ts'
import { startPostgres } from '../postgres.ts'

test('GraphQL dashboard orders', async t => {
  // Start a real store for dashboard reads.
  const { client, run } = await startPostgres(t)

  run('migrate')
  run('seed')

  const db = drizzle(client)
  const simulations = simulationRepository(db)

  const app = createApp(5173, db)
  t.after(() => app.close())

  const { purchase } = orderService(orderRepository(db))

  async function queryRun(fields: string) {
    const query = `{ currentSimulation { ${fields} } }`
    const response = await app.inject({ method: 'POST', url: '/graphql', payload: { query } })

    assert.equal(response.statusCode, 200)

    return response.json()
  }

  const simulation = await simulations.tryStart()
  assert.ok(simulation)

  const request = {
    simulationId: simulation.id,
    customerId: 'customer-001',
    requestKey: 'key-1',
    items: [{ productId: 'mouse', quantity: 2 }, { productId: 'keyboard', quantity: 1 }],
  }

  await t.test('lists newest first and reads confirmed prices after a catalog change', async () => {
    // Buy for two customers and change the catalog price.
    const first = await purchase(request)
    const last = await purchase({ ...request, requestKey: 'key-2', customerId: 'customer-002' })

    await client.query("UPDATE products SET unit_price_cents = 4000 WHERE id = 'mouse'")

    // Read the active run with and without limits.
    const result = await queryRun(`
      orders { id confirmedAt customerId customerName totalCents items { productId productName quantity unitPriceCents } }
      newest: orders(limit: 1) { id }
      none: orders(limit: 0) { id }
    `)

    // Preserve the prices from checkout.
    const summary = (order: typeof first, customerName: string) => ({
      id: order.id, confirmedAt: order.confirmedAt.toISOString(), customerId: order.customerId,
      customerName, totalCents: order.totalCents,
      items: [
        { productId: 'keyboard', productName: 'Keyboard', quantity: 1, unitPriceCents: 5900 },
        { productId: 'mouse', productName: 'Mouse', quantity: 2, unitPriceCents: 2900 },
      ],
    })

    assert.deepEqual(result, { data: { currentSimulation: {
      orders: [summary(last, 'Ari Bell'), summary(first, 'Ari Aoki')],
      newest: [{ id: last.id }],
      none: [],
    } } })
  })

  await t.test('another run cannot list a previous order', async () => {
    // Move to a fresh simulation after the purchases.
    await simulations.restart(request.simulationId)

    // Read the active dashboard.
    const result = await queryRun('orders { id }')

    // No previous orders appear.
    assert.deepEqual(result, { data: { currentSimulation: { orders: [] } } })
  })
})
