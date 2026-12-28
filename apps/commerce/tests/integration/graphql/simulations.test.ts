import assert from 'node:assert/strict'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../../src/app.ts'
import { simulationRepository } from '../../../src/repository/simulations.ts'
import { startPostgres } from '../postgres.ts'

test('restocking and restart affect only the current simulation', async t => {
  // Use seeded inventory and the same repository as the background worker.
  const { client, run } = await startPostgres(t)

  run('migrate')
  run('seed')

  const db = drizzle(client)
  const simulations = simulationRepository(db)
  const app = createApp(5173, db)
  t.after(() => app.close())

  async function request(query: string) {
    const response = await app.inject({ method: 'POST', url: '/graphql', payload: { query } })

    return response.json()
  }

  const current = '{ currentSimulation { id inventory { quantity } } }'
  const start = 'mutation { startSimulation { id } }'

  // Starting twice must reuse the open simulation.
  assert.equal((await request(current)).data.currentSimulation, null)
  const first = (await request(start)).data.startSimulation.id
  assert.equal((await request(start)).data.startSimulation.id, first)

  // Check the threshold on both sides and repeat without any sales.
  await client.query("UPDATE inventory SET quantity = CASE product_id WHEN 'mouse' THEN 0 WHEN 'monitor' THEN 30 ELSE 31 END")
  await simulations.restock()
  await simulations.restock()

  // Only the two low-stock items are restored, with no outbox entries.
  const items = (await request(current)).data.currentSimulation.inventory
  assert.deepEqual(items.map((item: { quantity: number }) => item.quantity), [31, 31, 200, 200, 31])
  assert.equal((await client.query('SELECT * FROM outbox')).rowCount, 0)

  // An inventory constraint forces failure after the previous run is closed.
  const restart = `mutation { restartSimulation(simulationId: "${first}") { id orders { id } inventory { quantity } } }`
  await client.query('UPDATE inventory SET quantity = 0')
  await client.query('ALTER TABLE inventory ADD CONSTRAINT reject_initial CHECK (quantity < 200)')

  // The original simulation must survive the rollback.
  assert.ok((await request(restart)).errors)
  assert.equal((await request(current)).data.currentSimulation.id, first)
  await client.query('ALTER TABLE inventory DROP CONSTRAINT reject_initial')

  // Competing restarts can replace the run only once.
  const responses = await Promise.all([request(restart), request(restart)])
  const next = responses.find(result => result.data)?.data.restartSimulation
  assert.equal(responses.filter(result => result.errors).length, 1)
  assert.notEqual(next.id, first)
  assert.deepEqual(next.orders, [])
  assert.deepEqual(next.inventory, Array(5).fill({ quantity: 200 }))

  // Restocking leaves the old run untouched.
  await simulations.restock()
  assert.equal((await request(current)).data.currentSimulation.id, next.id)
  assert.ok((await simulations.inventory(first)).every(item => item.quantity === 0))
})
