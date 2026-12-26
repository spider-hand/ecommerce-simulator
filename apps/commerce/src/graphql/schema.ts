import { readFileSync } from 'node:fs'
import { GraphQLScalarType } from 'graphql'
import { createSchema } from 'graphql-yoga'
import type { OrderService } from '../service/orders.ts'
import type { SimulationService } from '../service/simulations.ts'
import { customerResolvers } from './customers.ts'
import { orderResolvers } from './orders.ts'
import { simulationResolvers } from './simulations.ts'

const typeDefs = ['base', 'customers', 'inventory', 'simulations', 'orders'].map(name =>
  readFileSync(new URL(`./${name}.graphql`, import.meta.url), 'utf8'),
)

const baseResolvers = {
  DateTime: new GraphQLScalarType({
    name: 'DateTime',
    serialize: value => (value as Date).toISOString(),
  }),

  Query: { health: () => 'ok' },
}

export function commerceSchema(
  simulations: SimulationService,
  customerIds: () => Promise<string[]>,
  orders: OrderService,
) {
  return createSchema({
    typeDefs,
    resolvers: [baseResolvers, customerResolvers(customerIds), simulationResolvers(simulations), orderResolvers(orders)],
  })
}
