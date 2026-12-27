import { desc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { sales } from '../db/schema.ts'
import { uuidPattern } from '../utils/uuid.ts'

export type Sales = {
  simulationId: string
  orderCount: number
  revenueCents: number
  updatedAt: Date
}

export function salesRepository(db: NodePgDatabase) {
  return {
    async find(simulationId: string): Promise<Sales | undefined> {
      if (!uuidPattern.test(simulationId)) return undefined

      // Each row holds one second. Summing in time order gives the totals through
      // each second, including any corrections Flink made to earlier rows.
      const window = sql`(partition by ${sales.simulationId} order by ${sales.windowEnd})`

      // PostgreSQL computes both sums before sorting newest first and taking one row.
      // updatedAt is the end of that second, even when an older row was corrected.
      const [result] = await db.select({
        simulationId: sales.simulationId,
        orderCount: sql`sum(${sales.orderCount}) over ${window}`.mapWith(Number),
        revenueCents: sql`sum(${sales.revenueCents}) over ${window}`.mapWith(Number),
        updatedAt: sales.windowEnd,
      })
        .from(sales)
        .where(eq(sales.simulationId, simulationId))
        .orderBy(desc(sales.windowEnd))
        .limit(1)

      return result
    },
  }
}
