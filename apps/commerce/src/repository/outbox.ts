import { and, eq, isNull, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { outbox } from '../db/schema.ts'

export function outboxRepository(db: NodePgDatabase) {
  return {
    async listPending() {
      return db.select().from(outbox)
        .where(isNull(outbox.publishedAt))
        .orderBy(outbox.createdAt, outbox.orderId)
    },

    async markPublished(orderId: string) {
      await db.update(outbox)
        .set({ publishedAt: sql`now()` })
        .where(and(eq(outbox.orderId, orderId), isNull(outbox.publishedAt)))
    },
  }
}
