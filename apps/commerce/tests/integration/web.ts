import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../src/app.ts'
import { startPostgres } from './postgres.ts'

test('web integration against an isolated Commerce server', async t => {
  // Give the browser client a real store and a dedicated HTTP port.
  const { client, run } = await startPostgres(t)

  run('migrate')
  run('seed')

  const app = createApp(5173, drizzle(client))
  t.after(() => app.close())

  const url = await app.listen({ host: '127.0.0.1', port: 0 })

  // Run the web suite while the server is accepting requests.
  const suite = spawn('pnpm', ['--filter', 'web', 'exec', 'vitest', 'run', '--no-file-parallelism', '--environment', 'jsdom', 'tests/integration', '--exclude', 'tests/integration/api-client/analytics/**'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      COMMERCE_PORT: new URL(url).port,
      COMMERCE_TEST_PORT: String(client.options.port),
    },
  })

  // Propagate any failed UI assertion to the root test command.
  const [code] = await once(suite, 'close')
  assert.equal(code, 0)
})
