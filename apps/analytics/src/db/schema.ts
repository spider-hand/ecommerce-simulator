import { sql } from 'drizzle-orm'
import { bigint, check, integer, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core'

export const sales = pgTable('sales', {
  simulationId: uuid('simulation_id').notNull(),
  orderCount: integer('order_count').notNull(),
  revenueCents: bigint('revenue_cents', { mode: 'number' }).notNull(),
  windowEnd: timestamp('window_end', { withTimezone: true }).notNull(),
}, table => [
  primaryKey({ columns: [table.simulationId, table.windowEnd] }),
  check('nonnegative_order_count', sql`${table.orderCount} >= 0`),
  check('nonnegative_revenue', sql`${table.revenueCents} >= 0`),
])
