import { readFileSync } from 'node:fs'
import { GraphQLScalarType } from 'graphql'
import { createSchema } from 'graphql-yoga'
import type { OrderService } from '../service/orders.ts'
import type { SimulationService } from '../service/simulations.ts'
import { orderResolvers } from './orders.ts'
import { simulationResolvers } from './simulations.ts'

const typeDefs = ['base', 'inventory', 'simulations', 'orders'].map(name =>
  readFileSync(new URL(`./${name}.graphql`, import.meta.url), 'utf8'),
)

const baseResolvers = {
  DateTime: new GraphQLScalarType({
    name: 'DateTime',
    serialize: value => (value as Date).toISOString(),
  }),
}

export function commerceSchema(
  simulations: SimulationService,
  orders: OrderService,
) {
  return createSchema({
    typeDefs,
    resolvers: [baseResolvers, simulationResolvers(simulations), orderResolvers(orders)],
  })
}
