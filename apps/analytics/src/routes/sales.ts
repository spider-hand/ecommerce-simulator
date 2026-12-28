import type { JsonSchemaToTsProvider } from '@fastify/type-provider-json-schema-to-ts'
import type { FastifyInstance } from 'fastify'
import type { salesRepository } from '../repository/sales.ts'

const unavailable = { error: 'sales_unavailable' } as const

const schema = {
  operationId: 'getRevenueBySecond',
  tags: ['Sales'],
  summary: 'Read the latest stored seconds of revenue in chronological order',
  params: {
    type: 'object',
    required: ['simulationId'],
    properties: {
      simulationId: { type: 'string', format: 'uuid' },
    },
  },
  querystring: {
    type: 'object',
    required: ['limit'],
    properties: {
      limit: { type: 'integer', minimum: 1, maximum: 60 },
    },
  },
  response: {
    200: {
      description: 'Stored seconds only. Empty before the first result.',
      type: 'array',
      items: {
        title: 'RevenuePoint',
        description: 'Revenue for one stored second.',
        type: 'object',
        required: ['windowEnd', 'revenueCents'],
        properties: {
          windowEnd: { type: 'string', format: 'date-time', description: 'Exclusive end of the one-second window in UTC.' },
          revenueCents: { type: 'integer', minimum: 0, description: 'Revenue from orders confirmed in this second.' },
        },
      },
    },
    503: {
      title: 'RevenueUnavailable',
      description: 'Revenue history could not be read.',
      type: 'object',
      required: ['error'],
      properties: {
        error: { type: 'string', const: unavailable.error, description: 'Reason the request failed.' },
      },
    },
  },
} as const

export function salesRoutes(app: FastifyInstance, repository: ReturnType<typeof salesRepository>) {
  const api = app.withTypeProvider<JsonSchemaToTsProvider>()

  api.get('/simulations/:simulationId/revenue-by-second', { schema }, async (request, reply) => {
    const { simulationId } = request.params

    try {
      const points = await repository.history(simulationId, request.query.limit)

      return points.map(point => ({ ...point, windowEnd: point.windowEnd.toISOString() }))
    } catch (error) {
      request.log.error(error)

      return reply.code(503).send(unavailable)
    }
  })
}
