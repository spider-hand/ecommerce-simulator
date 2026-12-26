export type OrderRequest = {
  simulationId: string
  customerId: string
  requestKey: string
  items: readonly { productId: string; quantity: number }[]
}

export class PurchaseError extends Error {
  readonly code: 'PURCHASE_REJECTED' | 'INSUFFICIENT_STOCK'

  constructor(message: string, code: PurchaseError['code'] = 'PURCHASE_REJECTED') {
    super(message)
    this.code = code
  }
}

export function orderQuantities(items: OrderRequest['items']) {
  if (!items.length) throw new PurchaseError('Empty order')

  const quantities = new Map<string, number>()

  for (const { productId, quantity } of items) {
    if (quantities.has(productId)) throw new PurchaseError('Duplicate product')
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new PurchaseError('Invalid quantity')

    quantities.set(productId, quantity)
  }

  return quantities
}
