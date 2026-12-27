import { sql } from 'drizzle-orm'
import { check, integer, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'

export const sales = pgTable('sales', {
  simulationId: uuid('simulation_id').primaryKey(),
  orderCount: integer('order_count').notNull(),
  revenueCents: integer('revenue_cents').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
}, table => [
  check('nonnegative_order_count', sql`${table.orderCount} >= 0`),
  check('nonnegative_revenue', sql`${table.revenueCents} >= 0`),
])
