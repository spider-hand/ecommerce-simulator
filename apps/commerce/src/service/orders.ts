import type { OrderRepository, OrderRequest } from '../repository/orders.ts'

export function orderService(repository: OrderRepository) {
  return {
    async purchase(request: OrderRequest) {
      if (!request.requestKey.trim()) throw new Error('Missing request key')
      if (!request.items.length) throw new Error('Empty order')

      const products = new Set<string>()

      for (const { productId, quantity } of request.items) {
        if (products.has(productId)) throw new Error('Duplicate product')
        if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Invalid quantity')

        products.add(productId)
      }

      return repository.commit(request)
    },
  }
}
