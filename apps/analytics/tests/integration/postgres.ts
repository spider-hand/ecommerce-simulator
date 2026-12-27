import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'
import { Pool } from 'pg'

export async function startPostgres(t: TestContext) {
  const args = ['-f', '../../compose.yaml', '-p', 'analytics-test-' + randomUUID()]
  const env = {
    ...process.env,
    POSTGRES_PORT: '0',
    POSTGRES_DB: 'store',
    POSTGRES_USER: 'merchant',
    POSTGRES_PASSWORD: 'store_test',
    ANALYTICS_DB: 'reports',
    ANALYTICS_USER: 'analyst',
    ANALYTICS_PASSWORD: 'reports_test',
  }

  function compose(...command: string[]) {
    return execFileSync('docker', ['compose', ...args, ...command], {
      env,
      encoding: 'utf8',
      timeout: 90000,
    }).trim()
  }

  const clients: Pool[] = []

  t.after(async () => {
    try {
      await Promise.all(clients.map(client => client.end()))
    } finally {
      compose('down', '--volumes')
    }
  })

  compose('up', '-d', '--wait', '--wait-timeout', '60', 'postgres')

  const address = compose('port', 'postgres', '5432')
  assert.match(address, /^127\.0\.0\.1:[1-9]\d*$/)

  const port = address.split(':')[1]
  const analytics = { database: env.ANALYTICS_DB, user: env.ANALYTICS_USER, password: env.ANALYTICS_PASSWORD }
  const commerce = { database: env.POSTGRES_DB, user: env.POSTGRES_USER, password: env.POSTGRES_PASSWORD }

  function connect(service: typeof commerce, database = service.database) {
    const client = new Pool({
      host: '127.0.0.1',
      port: Number(port),
      ...service,
      database,
      connectionTimeoutMillis: 5000,
    })

    clients.push(client)

    return client
  }

  function run(script: 'migrate') {
    execFileSync(process.execPath, [`src/db/${script}.ts`], {
      env: { ...env, POSTGRES_PORT: port },
      timeout: 30000,
    })
  }

  return { client: connect(analytics), run, connect, analytics, commerce }
}
