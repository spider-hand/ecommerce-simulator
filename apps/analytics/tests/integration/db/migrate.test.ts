import assert from 'node:assert/strict'
import test from 'node:test'
import { startPostgres } from '../postgres.ts'

test('Analytics migrations are repeatable and database access is isolated', async t => {
  // Start with both roles and databases initialized by Compose.
  const db = await startPostgres(t)

  // Apply the Analytics migrations twice.
  db.run('migrate')
  db.run('migrate')

  // Each role can connect to its own database.
  await db.client.query('SELECT * FROM drizzle.__drizzle_migrations')
  await db.connect(db.commerce).query('SELECT 1')

  // PostgreSQL must deny both cross-service and administrative connections.
  for (const [role, other] of [[db.analytics, db.commerce], [db.commerce, db.analytics]]) {
    for (const database of [other.database, 'postgres', 'template1']) {
      await assert.rejects(db.connect(role, database).query('SELECT 1'), { code: '42501' })
    }
  }
})
