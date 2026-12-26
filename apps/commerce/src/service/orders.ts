import { PurchaseError, type OrderRequest } from '../domain/orders.ts'
import type { OrderRepository } from '../repository/orders.ts'

export function orderService(repository: OrderRepository) {
  return {
    async purchase(request: OrderRequest) {
      if (!request.requestKey.trim()) throw new PurchaseError('Missing request key')

      return repository.commit(request)
    },
  }
}

export type OrderService = ReturnType<typeof orderService>
