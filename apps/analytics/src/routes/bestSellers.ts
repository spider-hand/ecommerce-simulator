import type { FastifyInstance } from 'fastify'
import type { productSalesRepository } from '../repository/productSales.ts'
import { uuidPattern } from '../utils/uuid.ts'

export function bestSellersRoutes(app: FastifyInstance, repository: ReturnType<typeof productSalesRepository>) {
  app.get<{ Params: { simulationId: string } }>('/simulations/:simulationId/best-sellers', async (request, reply) => {
    const { simulationId } = request.params

    if (!uuidPattern.test(simulationId)) {
      return reply.code(400).send({ error: 'invalid_simulation_id' })
    }

    try {
      return await repository.bestSellers(simulationId)
    } catch (error) {
      request.log.error(error)

      return reply.code(503).send({ error: 'best_sellers_unavailable' })
    }
  })
}
