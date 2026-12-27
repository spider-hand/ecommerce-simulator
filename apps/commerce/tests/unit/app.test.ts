import assert from 'node:assert/strict'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createApp } from '../../src/app.ts'

test('health is available without a database', async t => {
  // Arrange an in-memory Fastify server.
  const app = createApp(5173, drizzle.mock())
  t.after(() => app.close())

  // Request the HTTP health endpoint.
  const response = await app.inject({ method: 'GET', url: '/health' })

  // Expect a healthy service.
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { status: 'ok' })
})

test('GraphQL resolves the browser health query', async t => {
  // Arrange the server with a custom web port.
  const app = createApp(5174, drizzle.mock())
  const origin = 'http://localhost:5174'
  t.after(() => app.close())

  // Send a JSON query through Fastify and Yoga.
  const response = await app.inject({
    method: 'POST',
    url: '/graphql',
    headers: { origin },
    payload: { query: 'query CheckCommerce { health }' },
  })

  // Expect a browser-readable GraphQL response.
  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['access-control-allow-origin'], origin)
  assert.deepEqual(response.json(), { data: { health: 'ok' } })
})

test('the web app can preflight a JSON POST', async t => {
  // Arrange the default local origin.
  const app = createApp(5173, drizzle.mock())
  const origin = 'http://localhost:5173'
  t.after(() => app.close())

  // Simulate the browser preflight.
  const response = await app.inject({
    method: 'OPTIONS',
    url: '/graphql',
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  })

  // Expect permission for the local origin and JSON requests.
  assert.equal(response.statusCode, 204)
  assert.equal(response.headers['access-control-allow-origin'], origin)
  assert.match(String(response.headers['access-control-allow-headers']), /content-type/i)
})
