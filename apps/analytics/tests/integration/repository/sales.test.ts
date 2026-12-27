import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sales } from '../../../src/db/schema.ts'
import { salesRepository } from '../../../src/repository/sales.ts'
import { startPostgres } from '../postgres.ts'

function postgresError(code: string) {
  return (error: unknown) => error instanceof Error && error.cause instanceof Error
    && 'code' in error.cause && error.cause.code === code
}

test('cumulative sales by simulation', async t => {
  // Start an empty Analytics database before applying its first migration.
  const { client, run } = await startPostgres(t)
  const db = drizzle(client)
  const repository = salesRepository(db)
  const simulationId = randomUUID()

  // Query the missing table and expect the PostgreSQL error to reach the caller.
  await assert.rejects(repository.find(simulationId), postgresError('42P01'))

  run('migrate')

  await t.test('missing results stay distinct from another simulation and a stored zero', async () => {
    // Only a different simulation has reported sales.
    const other = {
      simulationId: randomUUID(),
      orderCount: 3,
      revenueCents: 8700,
      updatedAt: new Date('2026-01-01T12:00:00Z'),
    }

    await db.insert(sales).values(other)

    // Read the target before and after its first result arrives.
    const missing = await repository.find(simulationId)
    const zero = { simulationId, orderCount: 0, revenueCents: 0, updatedAt: new Date('2026-01-01T12:01:00Z') }

    await db.insert(sales).values(zero)

    // Only the absent or malformed ID should yield no result.
    assert.equal(missing, undefined)
    assert.equal(await repository.find('invalid'), undefined)
    assert.deepEqual(await repository.find(simulationId), zero)
    assert.deepEqual(await repository.find(other.simulationId), other)
  })

  await t.test('the latest totals and update time replace the previous result', async () => {
    // Start another simulation with a confirmed order.
    const id = randomUUID()
    const initial = { simulationId: id, orderCount: 1, revenueCents: 2900, updatedAt: new Date('2026-01-01T12:02:00Z') }
    const latest = { orderCount: 2, revenueCents: 8800, updatedAt: new Date('2026-01-01T12:02:01Z') }

    await db.insert(sales).values(initial)

    // Replace the cumulative snapshot for this ID.
    await db.update(sales).set(latest).where(eq(sales.simulationId, id))

    // Expect exactly the updated snapshot.
    assert.deepEqual(await repository.find(id), { simulationId: id, ...latest })
  })

  await t.test('the database enforces one nonnegative result per simulation', async () => {
    // Store a valid snapshot for the uniqueness check.
    const result = { simulationId: randomUUID(), orderCount: 1, revenueCents: 5900, updatedAt: new Date() }
    await db.insert(sales).values(result)

    // Try a duplicate and negative totals, expecting the corresponding PostgreSQL violations.
    await assert.rejects(db.insert(sales).values(result).execute(), postgresError('23505'))

    for (const invalid of [{ orderCount: -1 }, { revenueCents: -1 }]) {
      const row = { ...result, simulationId: randomUUID(), ...invalid }

      await assert.rejects(db.insert(sales).values(row).execute(), postgresError('23514'))
    }
  })
})
