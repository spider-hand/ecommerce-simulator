import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import type { TestContext } from 'node:test'

async function availablePort() {
  // Kafka must advertise the host port before Docker starts the broker.
  const server = createServer().listen(0, '127.0.0.1')

  await once(server, 'listening')

  const address = server.address()

  server.close()
  await once(server, 'close')

  assert.ok(address && typeof address !== 'string')

  return address.port
}

export async function startKafka(t: TestContext) {
  const project = 'commerce-test-' + randomUUID()
  const port = await availablePort()

  function compose(...args: string[]) {
    execFileSync('docker', ['compose', '-f', '../../compose.yaml', '-p', project, ...args], {
      env: { ...process.env, KAFKA_PORT: String(port) },
      timeout: 120000,
    })
  }

  t.after(() => compose('down', '--volumes'))

  compose('up', '--wait', '--wait-timeout', '90', 'kafka')
  compose('exec', '-T', 'kafka', '/opt/kafka/bin/kafka-topics.sh', '--bootstrap-server', 'kafka:19092',
    '--create', '--topic', 'order-created', '--partitions', '1', '--replication-factor', '1')

  return '127.0.0.1:' + port
}
