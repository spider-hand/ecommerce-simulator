import DataLoader from 'dataloader'
import { GraphQLError } from 'graphql'
import type { OrderService } from '../service/orders.ts'
import type { Simulation } from '../service/simulations.ts'

export function orderLoaders(orders: OrderService) {
  return {
    customerNames: new DataLoader(async (ids: readonly string[]) => {
      const customers = await orders.customerNames(ids)
      const names = new Map(customers.map(customer => [customer.id, customer.name]))

      return ids.map(id => names.get(id))
    }),

    items: new DataLoader(async (ids: readonly string[]) => {
      const items = await orders.items(ids)
      const byOrder = Map.groupBy(items, item => item.orderId)

      return ids.map(id => byOrder.get(id) ?? [])
    }),
  }
}

type OrderContext = { loaders: ReturnType<typeof orderLoaders> }

export function orderResolvers(orders: OrderService) {
  return {
    Simulation: {
      orders(run: Simulation, { limit }: { limit?: number | null }) {
        if (limit != null && limit < 0) {
          throw new GraphQLError('Order limit must be nonnegative', {
            extensions: { code: 'BAD_USER_INPUT' },
          })
        }

        return orders.list(run.id, limit ?? undefined)
      },
    },

    Order: {
      customerName(order: { customerId: string }, _: unknown, { loaders }: OrderContext) {
        return loaders.customerNames.load(order.customerId)
      },

      items(order: { id: string }, _: unknown, { loaders }: OrderContext) {
        return loaders.items.load(order.id)
      },
    },
  }
}
