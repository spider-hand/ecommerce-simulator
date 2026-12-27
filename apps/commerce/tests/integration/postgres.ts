import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'
import { Pool } from 'pg'

export async function startPostgres(t: TestContext) {
  const project = 'commerce-test-' + randomUUID()
  const env = {
    ...process.env,
    POSTGRES_DB: 'commerce_test',
    POSTGRES_USER: 'commerce_test',
    POSTGRES_PASSWORD: 'test_only',
    POSTGRES_PORT: '0',
  }

  function compose(...args: string[]) {
    return execFileSync('docker', ['compose', '-f', '../../compose.yaml', '-p', project, ...args], {
      env,
      encoding: 'utf8',
      timeout: 90000,
    }).trim()
  }

  let client: Pool | undefined

  t.after(async () => {
    try {
      await client?.end()
    } finally {
      compose('down', '--volumes')
    }
  })

  execFileSync('sh', ['../../scripts/db-up.sh', '-f', '../../compose.yaml', '-p', project], { env, timeout: 90000 })

  const address = compose('port', 'postgres', '5432')
  assert.match(address, /^127\.0\.0\.1:[1-9]\d*$/)

  const port = address.split(':')[1]
  client = new Pool({
    host: '127.0.0.1',
    port: Number(port),
    database: env.POSTGRES_DB,
    user: env.POSTGRES_USER,
    password: env.POSTGRES_PASSWORD,
    connectionTimeoutMillis: 5000,
  })

  function run(script: 'migrate' | 'seed') {
    execFileSync(process.execPath, [`src/db/${script}.ts`], {
      env: { ...env, POSTGRES_PORT: port },
      timeout: 30000,
    })
  }

  return { client, run }
}
