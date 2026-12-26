import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import Fastify from 'fastify'
import { createYoga } from 'graphql-yoga'
import { Pool } from 'pg'
import { databaseConfig } from './db/connection.ts'
import { orderLoaders } from './graphql/orders.ts'
import { commerceSchema } from './graphql/schema.ts'
import { customerIds } from './repository/customers.ts'
import { orderRepository } from './repository/orders.ts'
import { simulationRepository } from './repository/simulations.ts'
import { orderService } from './service/orders.ts'
import { simulationService } from './service/simulations.ts'

export function createApp(webPort = 5173, db?: NodePgDatabase) {
  const app = Fastify()

  if (!db) {
    const pool = new Pool(databaseConfig())
    app.addHook('onClose', async () => pool.end())
    db = drizzle(pool)
  }

  const simulations = simulationService(simulationRepository(db))
  const orders = orderService(orderRepository(db))

  const yoga = createYoga({
    cors: { origin: ['http://localhost:' + webPort] },
    context: () => ({ loaders: orderLoaders(orders) }),
    schema: commerceSchema(simulations, () => customerIds(db), orders),
  })

  app.get('/health', async () => ({ status: 'ok' }))

  app.route({
    method: ['POST', 'OPTIONS'],
    url: yoga.graphqlEndpoint,
    async handler(request, reply) {
      const response = await yoga.handleNodeRequestAndResponse(request, reply, {})

      return reply.send(response)
    },
  })

  return app
}
