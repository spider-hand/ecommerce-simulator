import { expect, it } from 'vitest'
import { Configuration, SalesApi } from '../../../../../src/api-client/analytics/rest'

it('receives sales history and best sellers in the expected JSON formats over HTTP', async () => {
  // The Analytics integration suite provides one result for each endpoint.
  const api = new SalesApi(new Configuration({ basePath: process.env.ANALYTICS_TEST_URL }))
  const simulationId = process.env.ANALYTICS_TEST_ID!

  // Send both requests through the generated client.
  const history = await api.getSales({ simulationId })
  const ranking = await api.getBestSellers({ simulationId })

  // Check the fields and runtime types consumed by the web app.
  expect(history).toEqual([{
    windowEnd: expect.any(String),
    revenueCents: expect.any(Number),
    orderCount: expect.any(Number),
    cumulativeRevenueCents: expect.any(Number),
    cumulativeOrderCount: expect.any(Number),
  }])
  expect(ranking).toEqual([{ productId: expect.any(String), quantity: expect.any(Number) }])
})
