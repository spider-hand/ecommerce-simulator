import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { inventory, orderItems, orders } from '../../../src/db/schema.ts'
import { orderRepository } from '../../../src/repository/orders.ts'
import { simulationRepository } from '../../../src/repository/simulations.ts'
import { orderService } from '../../../src/service/orders.ts'
import { startPostgres } from '../postgres.ts'

function violatesConstraint(name: string) {
  return (error: unknown) => error instanceof Error && error.cause instanceof Error
    && 'constraint' in error.cause && error.cause.constraint === name
}

test('Commerce order transactions', async t => {
  // Use the real migrations, catalog and independent connections for competing operations.
  const { client, run } = await startPostgres(t)

  run('migrate')
  run('seed')

  const db = drizzle(client)
  const simulations = simulationRepository(db)
  const { purchase } = orderService(orderRepository(db))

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

    // Check the persisted header, price snapshots and both deductions.
    const { items, ...header } = request

    assert.ok(order.confirmedAt instanceof Date)
    assert.deepEqual(await db.select().from(orders).where(eq(orders.id, order.id)), [
      { ...header, id: order.id, confirmedAt: order.confirmedAt, totalCents: 11700 },
    ])
    assert.deepEqual(await db.select().from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(orderItems.productId), [
      { orderId: order.id, ...items[1], unitPriceCents: 5900 },
      { orderId: order.id, ...items[0], unitPriceCents: 2900 },
    ])

    const stock = await simulations.inventory(request.simulationId)
    assert.equal(stock.find(row => row.product.id === 'keyboard')?.quantity, 199)
    assert.equal(stock.find(row => row.product.id === 'mouse')?.quantity, 198)
  })

  await t.test('rejects missing references and partial availability without writes', async () => {
    // Snapshot all runs before trying orders with one invalid field or line.
    const request = await start()
    const before = await snapshot()

    // Try an unknown run, customer, product and a shortage on just one line.
    await assert.rejects(purchase({ ...request, simulationId: randomUUID() }), /Simulation is not open/)
    await assert.rejects(purchase({ ...request, customerId: 'missing' }), /Unknown customer/)
    await assert.rejects(purchase({ ...request, items: [...request.items, { productId: 'missing', quantity: 1 }] }), /Unknown product/)
    await assert.rejects(purchase({ ...request, items: [request.items[1], { productId: 'mouse', quantity: 201 }] }), /Insufficient stock/)

    // No order, line or stock row may have changed.
    assert.deepEqual(await snapshot(), before)
  })

  await t.test('a failure on the second deduction rolls back the first deduction and both inserts', async t => {
    // Force the mouse update to fail after the keyboard update.
    const request = await start()
    const before = await snapshot()

    await client.query("ALTER TABLE inventory ADD CONSTRAINT test_failure CHECK (product_id <> 'mouse' OR quantity <> 198) NOT VALID")
    t.after(async () => {
      await client.query('ALTER TABLE inventory DROP CONSTRAINT test_failure')
    })

    // Reach the test-only constraint during the transaction.
    await assert.rejects(purchase(request), violatesConstraint('test_failure'))

    // Even the earlier successful statements must be undone.
    assert.deepEqual(await snapshot(), before)
  })

  await t.test('a request key is unique only within one simulation', async () => {
    // Store one order and remember all persisted data.
    const request = await start()
    await purchase(request)
    const before = await snapshot()

    // A duplicate cannot change the original purchase.
    await assert.rejects(purchase(request), violatesConstraint('orders_simulation_request'))
    assert.deepEqual(await snapshot(), before)

    // A fresh run accepts the same key independently.
    await simulations.closeOpen(request.simulationId)
    const next = await start()
    const order = await purchase(next)

    assert.notEqual(order.simulationId, request.simulationId)
    assert.equal(order.requestKey, request.requestKey)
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

  async function waitForBlockedSession(blocker: number) {
    const deadline = Date.now() + 5000

    while (Date.now() < deadline) {
      const { rows } = await client.query<{ pid: number }>(
        'SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
        [blocker],
      )

      if (rows.length) return rows[0].pid

      await delay(10)
    }

    assert.fail(`No session blocked by ${blocker}`)
  }

  for (const quantity of [1, 201]) {
    const outcome = quantity === 1 ? 'commits' : 'rolls back'

    await t.test(`close waits until an accepted purchase ${outcome}`, async () => {
      // Hold stock so the purchase pauses after locking the open simulation.
      const request = { ...await start(), items: [{ productId: 'mouse', quantity }] }
      const holder = await client.connect()

      let released = false

      try {
        await holder.query('BEGIN')

        const { rows } = await holder.query(
          "SELECT pg_backend_pid() AS pid FROM inventory WHERE simulation_id = $1 AND product_id = 'mouse' FOR UPDATE",
          [request.simulationId],
        )

        // Observe the actual blocking chain before releasing the stock.
        const pending = purchase(request)
        const purchasePid = await waitForBlockedSession(rows[0].pid)
        const closing = simulations.closeOpen(request.simulationId)

        await waitForBlockedSession(purchasePid)
        await holder.query('COMMIT')
        released = true

        // Closing must succeed after either confirmation or insufficient stock.
        if (quantity === 1) {
          const order = await pending
          assert.equal(order.totalCents, 2900)
        } else {
          await assert.rejects(pending, /Insufficient stock/)
        }

        assert.ok((await closing)?.closedAt)
      } finally {
        holder.release(!released)
      }
    })
  }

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
})
