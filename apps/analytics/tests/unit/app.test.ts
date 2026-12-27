import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp } from '../../src/app.ts'

test('health is available without a database', async t => {
  // Arrange an in-memory Fastify server.
  const app = createApp()
  t.after(() => app.close())

  // Request the HTTP health endpoint.
  const response = await app.inject({ method: 'GET', url: '/health' })

  // Expect a healthy service.
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { status: 'ok' })
})
