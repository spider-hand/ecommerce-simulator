import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../../src/app.ts'
import { seedProducts } from '../../../src/db/catalog.ts'
import { startPostgres } from '../postgres.ts'

const fields = `id intakeStatus startedAt closedAt inventory {
  quantity product { id name iconPath unitPriceCents initialQuantity }
}`
const start = `mutation { startSimulation { ${fields} } }`
const restart = `mutation Restart($id: ID!) { restartSimulation(simulationId: $id) { ${fields} } }`

test('GraphQL simulations on an isolated store', async t => {
  // Set up the real migrations, catalog and independent pooled connections.
  const { client, run } = await startPostgres(t)
  run('migrate')
  run('seed')

  const app = createApp(5173, drizzle(client))
  t.after(() => app.close())

  async function request(query: string, id?: string) {
    const response = await app.inject({
      method: 'POST', url: '/graphql', payload: { query, variables: { id } },
    })

    assert.equal(response.statusCode, 200)
    return response.json()
  }

  async function execute(query: string, id?: string) {
    const result = await request(query, id)

    assert.equal(result.errors, undefined, JSON.stringify(result.errors))
    return result.data
  }

  await t.test('a failed stock copy rolls back the entire start', async () => {
    // Reject a seeded product only in this disposable database.
    await client.query("ALTER TABLE inventory ADD CONSTRAINT reject_mouse CHECK (product_id <> 'mouse')")

    // Trigger the failure and restore normal writes.
    const result = await request(start)
    await client.query('ALTER TABLE inventory DROP CONSTRAINT reject_mouse')

    // Neither the parent nor any stock rows may survive.
    assert.ok(result.errors?.length)
    assert.equal((await client.query('SELECT * FROM simulations')).rowCount, 0)
    assert.equal((await client.query('SELECT * FROM inventory')).rowCount, 0)
  })

  await t.test('concurrent starts and independent restart', async () => {
    // Expect a fresh copy of all five products, even after the failed start.
    const stock = seedProducts.map(product => ({ product, quantity: product.initialQuantity }))

    // Issue requests concurrently using separate pool connections.
    const [a, b] = await Promise.all([execute(start), execute(start)])
    const first = a.startSimulation

    // Expect one open simulation and exactly one inventory.
    assert.deepEqual(b.startSimulation, first)
    assert.equal(first.intakeStatus, 'OPEN')
    assert.equal(first.closedAt, null)
    assert.match(first.startedAt, /Z$/)
    assert.deepEqual(first.inventory, stock)
    assert.equal((await client.query('SELECT * FROM inventory')).rowCount, 5)
    assert.equal((await client.query('SELECT * FROM simulations')).rowCount, 1)

    // Simulate a purchase.
    await client.query("UPDATE inventory SET quantity = 7 WHERE product_id = 'headphones'")

    // Starting again preserves stock. Restart replaces the run.
    const current = (await execute(start)).startSimulation
    const next = (await execute(restart, first.id)).restartSimulation

    // The new run is fully stocked and the old run is closed.
    assert.equal(current.id, first.id)
    assert.equal(current.inventory[0].quantity, 7)
    assert.notEqual(next.id, first.id)
    assert.equal(next.intakeStatus, 'OPEN')
    assert.deepEqual(next.inventory, stock)
    const previous = await client.query('SELECT closed_at FROM simulations WHERE id = $1', [first.id])
    assert.ok(previous.rows[0].closed_at instanceof Date)
    assert.deepEqual((await execute(`{ currentSimulation { ${fields} } }`)).currentSimulation, next)
  })

  await t.test('unknown and malformed IDs have a stable public error', async () => {
    // Use an absent UUID and a value PostgreSQL cannot cast to UUID.
    for (const id of [randomUUID(), 'invalid']) {
      // Attempt to replace the active simulation.
      const result = await request(restart, id)

      // Return the same error for both invalid IDs.
      assert.equal(result.errors[0].extensions.code, 'SIMULATION_NOT_FOUND')
    }
  })
})
