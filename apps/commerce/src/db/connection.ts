import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

export async function withDatabase<T>(run: (db: NodePgDatabase) => Promise<T>) {
  const client = new Client({
    host: '127.0.0.1',
    port: Number(process.env.POSTGRES_PORT || 5432),
    database: process.env.POSTGRES_DB || 'commerce',
    user: process.env.POSTGRES_USER || 'commerce',
    password: process.env.POSTGRES_PASSWORD || 'local_only',
    connectionTimeoutMillis: 5000,
  })

  await client.connect()

  try {
    return await run(drizzle(client))
  } finally {
    await client.end()
  }
}
