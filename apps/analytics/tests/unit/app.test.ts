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

test('only the configured web origin can read responses across origins', async t => {
  // Configure a non-default browser port.
  const app = createApp(5174)
  t.after(() => app.close())

  // Request the same route from the configured and default origins.
  const url = '/simulations/invalid/revenue-by-second?limit=60'
  const allowed = await app.inject({ url, headers: { origin: 'http://localhost:5174' } })
  const denied = await app.inject({ url, headers: { origin: 'http://localhost:5173' } })

  // Only the configured origin receives permission.
  assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:5174')
  assert.equal(denied.headers['access-control-allow-origin'], undefined)
})
