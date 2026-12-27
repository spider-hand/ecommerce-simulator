import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { fullFormats } from 'ajv-formats/dist/formats.js'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../../src/app.ts'
import { inventory, orderItems, orders, outbox } from '../../../src/db/schema.ts'
import type { OrderRequest } from '../../../src/domain/orders.ts'
import schema from '../../../src/events/order-created.schema.json' with { type: 'json' }
import { simulationRepository } from '../../../src/repository/simulations.ts'
import { startPostgres } from '../postgres.ts'

test('GraphQL orders', async t => {
  // Use the real migrations, catalog and independent connections for competing operations.
  const { client, run } = await startPostgres(t)

  run('migrate')
  run('seed')

  const db = drizzle(client)
  const simulations = simulationRepository(db)

  const app = createApp(5173, db)
  t.after(() => app.close())

  const validateEvent = new Ajv2020({ formats: fullFormats }).compile(schema)

  async function assertPendingEvent(orderId: string) {
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId))
    const lines = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(orderItems.productId)
    const events = await db.select().from(outbox).where(eq(outbox.orderId, orderId))

    assert.equal(events.length, 1)

    const [event] = events

    assert.equal(event.publishedAt, null)
    assert.ok(validateEvent(event.payload), JSON.stringify(validateEvent.errors))
    assert.deepEqual(event.payload, {
      eventType: 'OrderCreated',
      simulationId: order.simulationId,
      orderId,
      confirmedAt: order.confirmedAt.toISOString(),
      totalCents: order.totalCents,
      items: lines.map(({ productId, quantity, unitPriceCents }) => ({ productId, quantity, unitPriceCents })),
    })
  }

  async function submitPurchase(input: OrderRequest) {
    const query = `mutation Buy($input: PurchaseInput!) {
      purchase(input: $input) { id simulationId customerId confirmedAt totalCents }
    }`

    const response = await app.inject({
      method: 'POST', url: '/graphql', payload: { query, variables: { input } },
    })

    assert.equal(response.statusCode, 200)

    return response.json()
  }

  async function purchase(input: OrderRequest) {
    const result = await submitPurchase(input)

    if (result.errors) {
      const expected = result.errors[0].message === 'Insufficient stock' ? 'INSUFFICIENT_STOCK' : 'PURCHASE_REJECTED'
      assert.equal(result.errors[0].extensions.code, expected)

      throw new Error(result.errors[0].message)
    }

    return result.data.purchase
  }

  async function queryRun(simulationId: string, fields: string) {
    const query = `query Read($id: ID!) { simulation(id: $id) { ${fields} } }`
    const response = await app.inject({
      method: 'POST', url: '/graphql', payload: { query, variables: { id: simulationId } },
    })

    assert.equal(response.statusCode, 200)

    return response.json()
  }

  async function start() {
    const simulation = await simulations.tryStart()
    assert.ok(simulation)

    return {
      simulationId: simulation.id,
      customerId: 'customer-001',
      requestKey: 'key-1',
      items: [{ productId: 'mouse', quantity: 2 }, { productId: 'keyboard', quantity: 1 }],
    }
  }

  async function snapshot() {
    return {
      orders: await db.select().from(orders).orderBy(orders.id),
      events: await db.select().from(outbox).orderBy(outbox.orderId),
      items: await db.select().from(orderItems).orderBy(orderItems.orderId, orderItems.productId),
      stock: await db.select().from(inventory).orderBy(inventory.simulationId, inventory.productId),
    }
  }

  // Give every case a new simulation, preserving earlier runs to catch unscoped writes.
  t.afterEach(async () => {
    await client.query('UPDATE simulations SET closed_at = clock_timestamp() WHERE closed_at IS NULL')
  })

  await t.test('saves the confirmation and deducts each product at its catalog price', async () => {
    // The seeded stock is 200 units per product.
    const request = await start()

    // Submit the lines in reverse product ID order.
    const order = await purchase(request)

    // Check the persisted header, price snapshots, pending event and both deductions.
    const { items, ...header } = request

    assert.deepEqual(order, {
      id: order.id, customerId: header.customerId, simulationId: header.simulationId,
      confirmedAt: new Date(order.confirmedAt).toISOString(), totalCents: 11700,
    })
    assert.deepEqual(await db.select().from(orders).where(eq(orders.id, order.id)), [
      { ...header, id: order.id, confirmedAt: new Date(order.confirmedAt), totalCents: 11700 },
    ])
    assert.deepEqual(await db.select().from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(orderItems.productId), [
      { orderId: order.id, ...items[1], unitPriceCents: 5900 },
      { orderId: order.id, ...items[0], unitPriceCents: 2900 },
    ])

    await assertPendingEvent(order.id)

    const stock = await simulations.inventory(request.simulationId)
    assert.equal(stock.find(row => row.product.id === 'keyboard')?.quantity, 199)
    assert.equal(stock.find(row => row.product.id === 'mouse')?.quantity, 198)
  })

  await t.test('rejects missing references and partial availability without writes', async () => {
    // Snapshot all runs before trying orders with one invalid field or line.
    const request = await start()
    const before = await snapshot()

    // Try an unknown run, customer, product and a shortage on just one line.
    await assert.rejects(purchase({ ...request, simulationId: 'invalid' }), /Simulation is not open/)
    await assert.rejects(purchase({ ...request, items: [] }), /Empty order/)
    await assert.rejects(purchase({ ...request, simulationId: randomUUID() }), /Simulation is not open/)
    await assert.rejects(purchase({ ...request, customerId: 'missing' }), /Unknown customer/)
    await assert.rejects(purchase({ ...request, items: [...request.items, { productId: 'missing', quantity: 1 }] }), /Unknown product/)
    await assert.rejects(purchase({ ...request, items: [request.items[1], { productId: 'mouse', quantity: 201 }] }), /Insufficient stock/)

    // No order, line, event or stock row may have changed.
    assert.deepEqual(await snapshot(), before)
  })

  await t.test('rolls back the entire purchase when the outbox insert fails', async () => {
    // Reject new outbox rows without checking events from previous simulations.
    const request = await start()
    const before = await snapshot()

    await client.query('ALTER TABLE outbox ADD CONSTRAINT reject_event CHECK (false) NOT VALID')

    try {
      // Submit an otherwise valid purchase through GraphQL.
      const result = await submitPurchase(request)

      // The mutation fails and no part of the purchase survives.
      assert.equal(result.data, null)
      assert.deepEqual(result.errors[0].path, ['purchase'])
      assert.deepEqual(await snapshot(), before)
    } finally {
      await client.query('ALTER TABLE outbox DROP CONSTRAINT reject_event')
    }
  })

  await t.test('only the simulation and key identify a confirmed purchase, even after closure', async () => {
    // Record the first confirmation and all effects.
    const request = await start()
    const order = await purchase(request)
    const before = await snapshot()

    // Retry with changed content, then retry after closing intake.
    const retry = await purchase({
      ...request, customerId: 'customer-002', items: [{ productId: 'monitor', quantity: 3 }],
    })

    await simulations.closeOpen(request.simulationId)

    const closedRetry = await purchase(request)
    const emptyRetry = await purchase({ ...request, items: [] })

    // All responses describe the original purchase without additional writes.
    assert.deepEqual(retry, order)
    assert.deepEqual(closedRetry, order)
    assert.deepEqual(emptyRetry, order)
    assert.deepEqual(await snapshot(), before)
    await assertPendingEvent(order.id)

    // Start a fresh simulation with the same key.
    const next = await start()
    const independent = await purchase(next)

    // This purchase belongs to the new simulation.
    assert.notEqual(independent.id, order.id)
    assert.equal(independent.simulationId, next.simulationId)
  })

  await t.test('simultaneous retries both confirm the last unit', async () => {
    // A second stock check would see a sold-out product.
    const request = { ...await start(), items: [{ productId: 'mouse', quantity: 1 }] }
    await client.query("UPDATE inventory SET quantity = 1 WHERE simulation_id = $1 AND product_id = 'mouse'", [request.simulationId])

    // Submit the same key on two HTTP requests.
    const [first, second] = await Promise.all([purchase(request), purchase(request)])

    // Both callers receive the same confirmation, with one event and one deduction.
    assert.deepEqual(second, first)
    await assertPendingEvent(first.id)
    assert.equal((await db.select().from(orders).where(eq(orders.simulationId, request.simulationId))).length, 1)
    assert.equal((await simulations.inventory(request.simulationId)).find(row => row.product.id === 'mouse')?.quantity, 0)
  })

  await t.test('only one buyer gets the last unit', async () => {
    // Leave one mouse in the current simulation.
    const request = { ...await start(), items: [{ productId: 'mouse', quantity: 1 }] }
    await client.query("UPDATE inventory SET quantity = 1 WHERE simulation_id = $1 AND product_id = 'mouse'", [request.simulationId])

    // Race distinct purchases on the pool.
    const results = await Promise.allSettled([purchase(request), purchase({ ...request, requestKey: 'key-2' })])

    // The loser sees the updated quantity after the lock is released.
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.match(results.find(result => result.status === 'rejected')!.reason.message, /Insufficient stock/)
    assert.equal((await db.select().from(orders).where(eq(orders.simulationId, request.simulationId))).length, 1)
    assert.equal((await simulations.inventory(request.simulationId)).find(row => row.product.id === 'mouse')?.quantity, 0)
  })

  await t.test('a closed simulation rejects new orders', async () => {
    // Close before the purchase takes its shared lock.
    const request = await start()
    await simulations.closeOpen(request.simulationId)
    const before = await snapshot()

    // Attempt a new order.
    await assert.rejects(purchase(request), /Simulation is not open/)

    // No purchase data or inventory changes survive.
    assert.deepEqual(await snapshot(), before)
  })

  await t.test('another run cannot list or retrieve a known order', async () => {
    // Confirm an order and move to a fresh simulation.
    const request = await start()
    const order = await purchase(request)
    await simulations.closeOpen(request.simulationId)
    const next = await start()

    // Query the new run with a foreign ID, an unknown ID and malformed input.
    const list = await queryRun(next.simulationId, 'orders { id }')
    const results = await Promise.all([order.id, randomUUID(), 'invalid'].map(id =>
      queryRun(next.simulationId, `order(id: "${id}") { id }`),
    ))

    // No previous orders appear, and no error reveals whether an ID exists elsewhere.
    assert.deepEqual(list, { data: { simulation: { orders: [] } } })

    for (const result of results) {
      assert.equal(result.errors[0].extensions.code, 'ORDER_NOT_FOUND')
      assert.equal(result.data, null)
    }
  })

  await t.test('lists newest first and reads confirmed prices after a catalog change', async () => {
    // Buy for two customers, close the run and change the current mouse price.
    const request = await start()
    const first = await purchase(request)
    const last = await purchase({ ...request, requestKey: 'key-2', customerId: 'customer-002' })

    await simulations.closeOpen(request.simulationId)
    await client.query("UPDATE products SET unit_price_cents = 4000 WHERE id = 'mouse'")

    // Read both list variants and the older order from the closed run.
    const fields = 'id confirmedAt customerId customerName totalCents'
    const result = await queryRun(request.simulationId, `
      orders { ${fields} }
      newest: orders(limit: 1) { id }
      none: orders(limit: 0) { id }
      order(id: "${first.id}") {
        ${fields}
        items { productId productName quantity unitPriceCents }
      }
    `)

    // Match the purchase confirmations and the original line prices.
    const summary = (order: typeof first, customerName: string) => ({
      id: order.id, confirmedAt: order.confirmedAt, customerId: order.customerId,
      customerName, totalCents: order.totalCents,
    })
    const older = summary(first, 'Ari Aoki')

    assert.deepEqual(result, { data: { simulation: {
      orders: [summary(last, 'Ari Bell'), older],
      newest: [{ id: last.id }],
      none: [],
      order: {
        ...older,
        items: [
          { productId: 'keyboard', productName: 'Keyboard', quantity: 1, unitPriceCents: 5900 },
          { productId: 'mouse', productName: 'Mouse', quantity: 2, unitPriceCents: 2900 },
        ],
      },
    } } })
  })
})
