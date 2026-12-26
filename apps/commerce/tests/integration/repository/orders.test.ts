import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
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

  await t.test('a waiting retry can commit after the first attempt rolls back', async () => {
    // Block the first purchase while it owns the advisory lock.
    const request = await start()
    const holder = await client.connect()

    try {
      await holder.query('BEGIN')

      const { rows } = await holder.query(
        "SELECT pg_backend_pid() AS pid FROM inventory WHERE simulation_id = $1 AND product_id = 'mouse' FOR UPDATE",
        [request.simulationId],
      )

      // Wait for both lock dependencies before allowing the oversized purchase to fail.
      const first = assert.rejects(purchase({
        ...request, items: [{ productId: 'mouse', quantity: 201 }],
      }), /Insufficient stock/)
      const firstPid = await waitForBlockedSession(rows[0].pid)
      const retry = purchase({ ...request, items: [{ productId: 'keyboard', quantity: 1 }] })

      await waitForBlockedSession(firstPid)
      await holder.query('COMMIT')
      await first

      // The other product shares no stock lock. Only a committed order consumes the key.
      assert.equal((await retry).totalCents, 5900)
    } finally {
      holder.release(true)
    }
  })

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
})
