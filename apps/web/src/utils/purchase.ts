type Stock = { product: { id: string }; quantity: number }

function randomInt(min: number, max: number, random: () => number) {
  return min + Math.floor(random() * (max - min + 1))
}

export function generatePurchase(
  customerIds: readonly string[],
  inventory: readonly Stock[],
  random = Math.random,
) {
  const available = inventory.filter(item => item.quantity > 0)

  if (!available.length) return null
  if (!customerIds.length) throw new Error('No customers available')

  const customerId = customerIds[randomInt(0, customerIds.length - 1, random)]
  const count = randomInt(1, Math.min(3, available.length), random)

  const items = Array.from({ length: count }, () => {
    const index = randomInt(0, available.length - 1, random)
    const [stock] = available.splice(index, 1)

    return {
      productId: stock.product.id,
      quantity: randomInt(1, Math.min(5, stock.quantity), random),
    }
  })

  return { customerId, items }
}

export function nextPurchaseDelayMs(random = Math.random) {
  return randomInt(200, 500, random)
}
