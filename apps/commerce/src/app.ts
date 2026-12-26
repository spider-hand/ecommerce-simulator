import Fastify from 'fastify'
import { createSchema, createYoga } from 'graphql-yoga'

export function createApp(webPort = 5173) {
  const app = Fastify()
  const yoga = createYoga({
    cors: { origin: ['http://localhost:' + webPort] },
    schema: createSchema({
      typeDefs: 'type Query { health: String! }',
      resolvers: { Query: { health: () => 'ok' } },
    }),
  })

  app.get('/health', async () => ({ status: 'ok' }))

  app.route({
    method: ['POST', 'OPTIONS'],
    url: yoga.graphqlEndpoint,
    async handler(request, reply) {
      const response = await yoga.handleNodeRequestAndResponse(request, reply, {})

      return reply.send(response)
    },
  })

  return app
}
