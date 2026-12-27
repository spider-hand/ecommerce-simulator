import { eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { sales } from '../db/schema.ts'
import { uuidPattern } from '../utils/uuid.ts'

export type Sales = typeof sales.$inferSelect

export function salesRepository(db: NodePgDatabase) {
  return {
    async find(simulationId: string): Promise<Sales | undefined> {
      if (!uuidPattern.test(simulationId)) return undefined

      const [result] = await db.select().from(sales).where(eq(sales.simulationId, simulationId))

      return result
    },
  }
}
