import { eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { sales } from '../db/schema.ts'

export function salesRepository(db: NodePgDatabase) {
  return {
    async history(simulationId: string) {
      // Recompute both totals so a correction affects every subsequent second.
      const window = sql`(partition by ${sales.simulationId} order by ${sales.windowEnd})`

      return db.select({
        windowEnd: sales.windowEnd,
        revenueCents: sales.revenueCents,
        orderCount: sales.orderCount,
        cumulativeRevenueCents: sql`sum(${sales.revenueCents}) over ${window}`.mapWith(Number),
        cumulativeOrderCount: sql`sum(${sales.orderCount}) over ${window}`.mapWith(Number),
      })
        .from(sales)
        .where(eq(sales.simulationId, simulationId))
        .orderBy(sales.windowEnd)
    },
  }
}
