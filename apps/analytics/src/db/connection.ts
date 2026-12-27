import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

export function databaseConfig() {
  return {
    host: process.env.POSTGRES_HOST || '127.0.0.1',
    port: Number(process.env.POSTGRES_PORT || 5432),
    database: process.env.ANALYTICS_DB || 'analytics',
    user: process.env.ANALYTICS_USER || 'analytics',
    password: process.env.ANALYTICS_PASSWORD || 'analytics_local_only',
    connectionTimeoutMillis: 5000,
  }
}

export async function withDatabase<T>(run: (db: NodePgDatabase) => Promise<T>) {
  const client = new Client(databaseConfig())

  await client.connect()

  try {
    return await run(drizzle(client))
  } finally {
    await client.end()
  }
}
