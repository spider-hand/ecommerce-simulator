import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sales } from '../../../src/db/schema.ts'
import { startPostgres } from '../postgres.ts'

function postgresError(code: string) {
  return (error: unknown) => error instanceof Error && error.cause instanceof Error
    && 'code' in error.cause && error.cause.code === code
}

test('the database enforces one nonnegative result per simulation and window', async t => {
  // Migrate an isolated database and store one valid snapshot.
  const { client, run } = await startPostgres(t)
  run('migrate')

  const db = drizzle(client)
  const result = { simulationId: randomUUID(), orderCount: 1, revenueCents: 5900, windowEnd: new Date() }
  await db.insert(sales).values(result)

  // Try a duplicate and negative totals, expecting the corresponding PostgreSQL violations.
  await assert.rejects(db.insert(sales).values(result).execute(), postgresError('23505'))

  for (const invalid of [{ orderCount: -1 }, { revenueCents: -1 }]) {
    const row = { ...result, simulationId: randomUUID(), ...invalid }

    await assert.rejects(db.insert(sales).values(row).execute(), postgresError('23514'))
  }
})
