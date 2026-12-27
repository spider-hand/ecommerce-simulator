import assert from 'node:assert/strict'
import test from 'node:test'
import type { Pool } from 'pg'
import { startPostgres } from '../postgres.ts'

async function snapshot(client: Pool) {
  return {
    products: (await client.query('SELECT * FROM products ORDER BY id')).rows,
    customers: (await client.query('SELECT * FROM customers ORDER BY id')).rows,
  }
}

for (const volume of ['fresh', 'existing']) {
  test(`migrations isolate Analytics and Commerce (${volume} volume)`, async t => {
    // Capture the seeded Commerce catalog before upgrading an existing volume.
    let before: Awaited<ReturnType<typeof snapshot>> | undefined

    async function captureCatalog(client: Pool) {
      before = await snapshot(client)
      assert.ok(before.products.length > 0)
      assert.ok(before.customers.length > 0)
    }

    const db = await startPostgres(t, volume === 'existing' ? captureCatalog : undefined)

    // Repeat startup and both migrations without resetting the volume.
    db.run('migrate', 'commerce')
    db.run('migrate')
    db.up()
    db.run('migrate', 'commerce')
    db.run('migrate')

    // Each service can read its migration history and Commerce retains all prior rows.
    const store = db.connect(db.commerce)
    await db.client.query('SELECT * FROM drizzle.__drizzle_migrations')
    await store.query('SELECT * FROM drizzle.__drizzle_migrations')

    if (before) {
      assert.deepEqual(await snapshot(store), before)
    }

    // PostgreSQL must deny both cross-service and administrative connections.
    for (const [role, other] of [[db.analytics, db.commerce], [db.commerce, db.analytics]]) {
      for (const database of [other.database, 'postgres', 'template1']) {
        await assert.rejects(db.connect(role, database).query('SELECT 1'), { code: '42501' })
      }
    }
  })
}
