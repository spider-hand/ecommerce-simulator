import { GraphQLError } from 'graphql'
import { PurchaseError, type OrderRequest } from '../domain/orders.ts'
import type { OrderService } from '../service/orders.ts'

export function orderResolvers(orders: OrderService) {
  return {
    Mutation: {
      async purchase(_: unknown, { input }: { input: OrderRequest }) {
        try {
          return await orders.purchase(input)
        } catch (error) {
          if (!(error instanceof PurchaseError)) throw error

          throw new GraphQLError(error.message, { extensions: { code: 'PURCHASE_REJECTED' } })
        }
      },
    },
  }
}
