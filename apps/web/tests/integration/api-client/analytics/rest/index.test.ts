import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { Configuration, SalesApi } from '../../../../../src/api-client/analytics/rest'

it('reads pending and populated sales from Analytics', async () => {
  // Use the server and simulation created by the Analytics integration suite.
  const api = new SalesApi(new Configuration({ basePath: process.env.ANALYTICS_TEST_URL }))
  const simulationId = process.env.ANALYTICS_TEST_ID!
  const missingId = randomUUID()

  // Request each summary through the generated fetch client.
  const pending = await api.getSales({ simulationId: missingId })
  const ready = await api.getSales({ simulationId })

  // Preserve null for pending results and deserialize all populated fields.
  expect(pending).toEqual({ simulationId: missingId, status: 'pending', sales: null })
  expect(ready).toEqual({
    simulationId,
    status: 'ready',
    sales: { orderCount: 2, revenueCents: 8800, updatedAt: '2026-01-01T12:00:00.000Z' },
  })
})
