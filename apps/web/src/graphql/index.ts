import { GraphQLClient } from 'graphql-request'

export const client = new GraphQLClient('http://localhost:' + import.meta.env.COMMERCE_PORT + '/graphql')
