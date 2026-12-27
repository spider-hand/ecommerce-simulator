import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'
import { Pool } from 'pg'

export async function startPostgres(t: TestContext, beforeUpgrade?: (commerce: Pool) => Promise<void>) {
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

  function postgresPort() {
    const address = compose('port', 'postgres', '5432')
    assert.match(address, /^127\.0\.0\.1:[1-9]\d*$/)

    return address.split(':')[1]
  }

  function up() {
    execFileSync('sh', ['../../scripts/db-up.sh', ...args], { env, timeout: 90000 })
  }

  function run(script: 'migrate'): void
  function run(script: 'migrate' | 'seed', service: 'commerce'): void
  function run(script: 'migrate' | 'seed', service: 'analytics' | 'commerce' = 'analytics') {
    execFileSync(process.execPath, [`src/db/${script}.ts`], {
      cwd: '../' + service,
      env: { ...env, POSTGRES_PORT: port },
      timeout: 30000,
    })
  }

  const analytics = { database: env.ANALYTICS_DB, user: env.ANALYTICS_USER, password: env.ANALYTICS_PASSWORD }
  const commerce = { database: env.POSTGRES_DB, user: env.POSTGRES_USER, password: env.POSTGRES_PASSWORD }

  let port: string

  function pool(service: typeof commerce) {
    return new Pool({
      host: '127.0.0.1',
      port: Number(port),
      ...service,
      connectionTimeoutMillis: 5000,
    })
  }

  const clients: Pool[] = []

  t.after(async () => {
    try {
      await Promise.all(clients.map(client => client.end()))
    } finally {
      compose('down', '--volumes')
    }
  })

  if (beforeUpgrade) {
    // Recreate the Commerce-only volume before provisioning Analytics.
    compose('up', '-d', '--wait', '--wait-timeout', '60', 'postgres')
    const psql = ['exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'postgres', '-c']
    compose(...psql, "CREATE ROLE merchant LOGIN PASSWORD 'store_test'")
    compose(...psql, 'CREATE DATABASE store OWNER merchant')

    port = postgresPort()
    run('migrate', 'commerce')
    run('seed', 'commerce')

    const previous = pool(commerce)

    try {
      await beforeUpgrade(previous)
    } finally {
      await previous.end()
    }

    compose('down')
  }

  up()
  port = postgresPort()

  function connect(service: typeof commerce, database = service.database) {
    const client = pool({ ...service, database })
    clients.push(client)

    return client
  }

  return { client: connect(analytics), run, up, connect, analytics, commerce }
}
