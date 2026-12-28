import { desc, eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { sales } from '../db/schema.ts'

export function salesRepository(db: NodePgDatabase) {
  return {
    async history(simulationId: string, limit: number) {
      const points = await db.select({
        windowEnd: sales.windowEnd,
        revenueCents: sales.revenueCents,
      })
        .from(sales)
        .where(eq(sales.simulationId, simulationId))
        .orderBy(desc(sales.windowEnd))
        .limit(limit)

      return points.reverse()
    },
  }
}
