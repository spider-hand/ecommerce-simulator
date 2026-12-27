import cors from '@fastify/cors'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import Fastify from 'fastify'
import { Pool } from 'pg'
import { databaseConfig } from './db/connection.ts'
import { productSalesRepository } from './repository/productSales.ts'
import { salesRepository } from './repository/sales.ts'
import { bestSellersRoutes } from './routes/bestSellers.ts'
import { salesRoutes } from './routes/sales.ts'

export function createApp(webPort = 5173, db?: NodePgDatabase) {
  const app = Fastify()

  if (!db) {
    const pool = new Pool(databaseConfig())
    app.addHook('onClose', async () => pool.end())
    db = drizzle(pool)
  }

  app.register(cors, { origin: ['http://localhost:' + webPort], methods: ['GET'] })

  app.get('/health', async () => ({ status: 'ok' }))

  salesRoutes(app, salesRepository(db))
  bestSellersRoutes(app, productSalesRepository(db))

  return app
}
