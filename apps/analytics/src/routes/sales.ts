import type { FastifyInstance } from 'fastify'
import type { salesRepository } from '../repository/sales.ts'
import { uuidPattern } from '../utils/uuid.ts'

export function salesRoutes(app: FastifyInstance, repository: ReturnType<typeof salesRepository>) {
  app.get<{ Params: { simulationId: string } }>('/simulations/:simulationId/sales', async (request, reply) => {
    const { simulationId } = request.params

    if (!uuidPattern.test(simulationId)) {
      return reply.code(400).send({ error: 'invalid_simulation_id' })
    }

    let result

    try {
      result = await repository.find(simulationId)
    } catch (error) {
      request.log.error(error)

      return reply.code(503).send({ error: 'sales_unavailable' })
    }

    if (!result) {
      return { simulationId, status: 'pending', sales: null }
    }

    const { orderCount, revenueCents, updatedAt } = result

    return {
      simulationId,
      status: 'ready',
      sales: { orderCount, revenueCents, updatedAt: updatedAt.toISOString() },
    }
  })
}
