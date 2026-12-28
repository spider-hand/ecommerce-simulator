import type { FastifyInstance } from 'fastify'
import type { salesRepository } from '../repository/sales.ts'
import { uuidPattern } from '../utils/uuid.ts'

const MAX_REVENUE_POINTS = 60

type RevenueRequest = {
  Params: { simulationId: string }
  Querystring: { limit?: string }
}

export function salesRoutes(app: FastifyInstance, repository: ReturnType<typeof salesRepository>) {
  app.get<RevenueRequest>('/simulations/:simulationId/revenue-by-second', async (request, reply) => {
    const { simulationId } = request.params

    if (!uuidPattern.test(simulationId)) {
      return reply.code(400).send({ error: 'invalid_simulation_id' })
    }

    const { limit: rawLimit } = request.query
    const limit = Number(rawLimit)

    if (typeof rawLimit !== 'string' || !/^[1-9]\d*$/.test(rawLimit) || limit > MAX_REVENUE_POINTS) {
      return reply.code(400).send({ error: 'invalid_limit' })
    }

    try {
      return await repository.history(simulationId, limit)
    } catch (error) {
      request.log.error(error)

      return reply.code(503).send({ error: 'sales_unavailable' })
    }
  })
}
