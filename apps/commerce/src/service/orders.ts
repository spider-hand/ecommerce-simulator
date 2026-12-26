import { PurchaseError, type OrderRequest } from '../domain/orders.ts'
import type { OrderRepository } from '../repository/orders.ts'

export function orderService(repository: OrderRepository) {
  return {
    list: repository.list,
    find: repository.find,
    customerNames: repository.customerNames,
    items: repository.items,

    async purchase(request: OrderRequest) {
      if (!request.requestKey.trim()) throw new PurchaseError('Missing request key')

      return repository.commit(request)
    },
  }
}

export type OrderService = ReturnType<typeof orderService>
