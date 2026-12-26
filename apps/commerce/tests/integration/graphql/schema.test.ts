import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../../src/app.ts'
import { seedCustomers, seedProducts } from '../../../src/db/catalog.ts'
import { startPostgres } from '../postgres.ts'

const fields = `id intakeStatus startedAt closedAt inventory {
  quantity product { id name iconPath unitPriceCents initialQuantity }
}`
const start = `mutation { startSimulation { ${fields} } }`
const close = `mutation End($id: ID!) { closeSimulation(simulationId: $id) { ${fields} } }`
const read = `query Run($id: ID!) { simulation(id: $id) { ${fields} } }`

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

  // Fetch the customer pool through the public API.
  const { customerIds } = await execute('{ customerIds }')

  // Expect all seeded IDs in stable order.
  assert.deepEqual(customerIds, seedCustomers.map(customer => customer.id))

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

  await t.test('concurrent starts, repeated close and independent restart', async () => {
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

    // Simulate a purchase before the order API exists.
    await client.query("UPDATE inventory SET quantity = 7 WHERE product_id = 'headphones'")

    // Start again and close twice.
    const current = (await execute(start)).startSimulation
    const closed = (await execute(close, first.id)).closeSimulation
    const repeated = (await execute(close, first.id)).closeSimulation

    // The second start preserves stock and closing preserves the original timestamp.
    assert.equal(current.id, first.id)
    assert.equal(current.startedAt, first.startedAt)
    assert.equal(current.inventory[0].quantity, 7)
    assert.equal(closed.intakeStatus, 'CLOSED')
    assert.ok(Date.parse(closed.closedAt) >= Date.parse(first.startedAt))
    assert.deepEqual(repeated, closed)

    // Restart, then deliver a delayed close for the first simulation.
    const next = (await execute(start)).startSimulation
    await execute(close, first.id)

    // The previous inventory stays readable and the new run remains open.
    assert.notEqual(next.id, first.id)
    assert.equal(next.intakeStatus, 'OPEN')
    assert.deepEqual(next.inventory, stock)
    assert.deepEqual((await execute(read, first.id)).simulation, closed)
    assert.deepEqual((await execute(read, next.id)).simulation, next)
  })

  await t.test('unknown and malformed IDs have a stable public error', async () => {
    // Use an absent UUID and a value PostgreSQL cannot cast to UUID.
    for (const id of [randomUUID(), 'invalid']) {
      // Try both operations that accept IDs.
      for (const query of [read, close]) {
        const result = await request(query, id)

        // Expect a domain error for each request.
        assert.equal(result.errors[0].extensions.code, 'SIMULATION_NOT_FOUND')
      }
    }
  })
})
