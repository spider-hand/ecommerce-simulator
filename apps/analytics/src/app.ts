import cors from '@fastify/cors'
import swagger from '@fastify/swagger'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import Fastify, { type FastifyInstance } from 'fastify'
import { Pool } from 'pg'
import { databaseConfig } from './db/connection.ts'
import { productSalesRepository } from './repository/productSales.ts'
import { salesRepository } from './repository/sales.ts'
import { bestSellersRoutes } from './routes/bestSellers.ts'
import { salesRoutes } from './routes/sales.ts'

export function createApp(webPort = 5173, db?: NodePgDatabase) {
  const app = Fastify()

  app.register(analytics, { webPort, db })

  return app
}

export default async function analytics(app: FastifyInstance, options: { webPort?: number, db?: NodePgDatabase }) {
  let { webPort = 5173, db } = options

  if (!db) {
    const pool = new Pool(databaseConfig())
    app.addHook('onClose', async () => pool.end())
    db = drizzle(pool)
  }

  app.register(cors, { origin: ['http://localhost:' + webPort], methods: ['GET'] })

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: { title: 'Analytics', version: '3.0.0' },
      servers: [{ url: 'http://localhost:4001' }],
    },
  })

  app.get('/health', { schema: { hide: true } }, async () => ({ status: 'ok' }))

  salesRoutes(app, salesRepository(db))
  bestSellersRoutes(app, productSalesRepository(db))
}
