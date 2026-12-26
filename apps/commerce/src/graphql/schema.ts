import { readFileSync } from 'node:fs'
import { GraphQLScalarType } from 'graphql'
import { createSchema } from 'graphql-yoga'
import type { SimulationService } from '../service/simulations.ts'
import { customerResolvers } from './customers.ts'
import { simulationResolvers } from './simulations.ts'

const typeDefs = ['base', 'customers', 'inventory', 'simulations'].map(name =>
  readFileSync(new URL(`./${name}.graphql`, import.meta.url), 'utf8'),
)

const baseResolvers = {
  DateTime: new GraphQLScalarType({
    name: 'DateTime',
    serialize: value => (value as Date).toISOString(),
  }),

  Query: { health: () => 'ok' },
}

export function commerceSchema(simulations: SimulationService, customerIds: () => Promise<string[]>) {
  return createSchema({
    typeDefs,
    resolvers: [baseResolvers, customerResolvers(customerIds), simulationResolvers(simulations)],
  })
}
