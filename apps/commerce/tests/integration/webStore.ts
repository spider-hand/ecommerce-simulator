import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { orderRepository } from '../../src/repository/orders.ts'
import { simulationRepository } from '../../src/repository/simulations.ts'
import { orderService } from '../../src/service/orders.ts'
import { intakeStatus } from '../../src/service/simulations.ts'

export function webStore(port: number) {
  if (!Number.isInteger(port) || port <= 0) throw new Error('Missing isolated Commerce test port')

  const pool = new Pool({
    host: '127.0.0.1', port, database: 'commerce_test', user: 'commerce_test', password: 'test_only',
  })
  const db = drizzle(pool)
  const simulations = simulationRepository(db)
  const orders = orderService(orderRepository(db))

  async function getSimulation(id: string) {
    const simulation = await simulations.find(id)

    if (!simulation) throw new Error('Unknown test simulation')

    return { intakeStatus: intakeStatus(simulation), orders: await orders.list(id) }
  }

  return {
    purchase: orders.purchase,
    getSimulation,
    async closeSimulation(id: string) {
      await simulations.closeOpen(id)

      return getSimulation(id)
    },
    dispose: () => pool.end(),
  }
}
