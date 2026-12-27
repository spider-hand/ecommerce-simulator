import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../src/app.ts'
import { sales } from '../../src/db/schema.ts'
import { startPostgres } from './postgres.ts'

test('generated web client against an isolated Analytics server', async t => {
  // Give the client a known result and an ephemeral HTTP port.
  const { client, run } = await startPostgres(t)
  run('migrate')

  const db = drizzle(client)
  const simulationId = randomUUID()
  await db.insert(sales).values([
    { simulationId, orderCount: 1, revenueCents: 4000, windowEnd: new Date('2026-01-01T11:59:59Z') },
    { simulationId, orderCount: 1, revenueCents: 4800, windowEnd: new Date('2026-01-01T12:00:00Z') },
  ])

  const app = createApp(5173, db)
  t.after(() => app.close())

  const url = await app.listen({ host: '127.0.0.1', port: 0 })

  // Exercise the generated client over HTTP without starting Commerce.
  const suite = spawn('pnpm', ['--filter', 'web', 'exec', 'vitest', 'run', 'tests/integration/api-client/analytics'], {
    stdio: 'inherit',
    env: { ...process.env, ANALYTICS_TEST_URL: url, ANALYTICS_TEST_ID: simulationId },
  })

  // Propagate client failures to the integration command.
  const [code] = await once(suite, 'close')
  assert.equal(code, 0)
})
