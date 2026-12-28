import { and, eq, isNull, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { outbox } from '../db/schema.ts'

export const OUTBOX_BATCH_SIZE = 100

export function outboxRepository(db: NodePgDatabase) {
  return {
    async listPending() {
      return db.select().from(outbox)
        .where(isNull(outbox.publishedAt))
        .orderBy(outbox.createdAt, outbox.orderId)
        .limit(OUTBOX_BATCH_SIZE)
    },

    async markPublished(orderId: string) {
      await db.update(outbox)
        .set({ publishedAt: sql`now()` })
        .where(and(eq(outbox.orderId, orderId), isNull(outbox.publishedAt)))
    },
  }
}
