import type { JsonSchemaToTsProvider } from '@fastify/type-provider-json-schema-to-ts'
import type { FastifyInstance } from 'fastify'
import type { productSalesRepository } from '../repository/productSales.ts'

const unavailable = { error: 'best_sellers_unavailable' } as const

const schema = {
  operationId: 'getBestSellers',
  tags: ['Sales'],
  summary: 'Read the latest ten-second ranking by units sold',
  params: {
    type: 'object',
    required: ['simulationId'],
    properties: {
      simulationId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      description: 'Descending quantity, then ascending product ID. Empty if no products rank.',
      type: 'array',
      items: {
        title: 'BestSeller',
        description: 'A product sold in the latest ten-second window.',
        type: 'object',
        required: ['productId', 'quantity'],
        properties: {
          productId: { type: 'string', description: 'Product identifier from Commerce.' },
          quantity: { type: 'integer', minimum: 1, description: 'Units sold in the window.' },
        },
      },
    },
    503: {
      title: 'BestSellersUnavailable',
      description: 'Best sellers could not be read.',
      type: 'object',
      required: ['error'],
      properties: {
        error: { type: 'string', const: unavailable.error, description: 'Reason the request failed.' },
      },
    },
  },
} as const

export function bestSellersRoutes(app: FastifyInstance, repository: ReturnType<typeof productSalesRepository>) {
  const api = app.withTypeProvider<JsonSchemaToTsProvider>()

  api.get('/simulations/:simulationId/best-sellers', { schema }, async (request, reply) => {
    const { simulationId } = request.params

    try {
      return await repository.bestSellers(simulationId)
    } catch (error) {
      request.log.error(error)

      return reply.code(503).send(unavailable)
    }
  })
}
