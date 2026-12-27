import { eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { productSales } from '../db/schema.ts'

export function productSalesRepository(db: NodePgDatabase) {
  return {
    async bestSellers(simulationId: string) {
      const [result] = await db.select().from(productSales)
        .where(eq(productSales.simulationId, simulationId))

      if (!result) return []

      // JSON objects have no ranking order. Sort by units sold, then by product ID for ties.
      return Object.entries(result.ranking)
        .map(([productId, quantity]) => ({ productId, quantity, windowEnd: result.windowEnd }))
        .sort((a, b) => b.quantity - a.quantity || a.productId.localeCompare(b.productId))
    },
  }
}
