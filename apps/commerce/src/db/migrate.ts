import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { withDatabase } from './connection.ts'

const migrationsFolder = fileURLToPath(new URL('../../drizzle/', import.meta.url))

await withDatabase(db => migrate(db, { migrationsFolder }))
