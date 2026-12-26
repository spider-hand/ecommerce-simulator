import { sql } from 'drizzle-orm'
import { check, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

export const products = pgTable('products', {
  id: text().primaryKey(),
  name: text().notNull(),
  iconPath: text('icon_path').notNull(),
  unitPriceCents: integer('unit_price_cents').notNull(),
  initialQuantity: integer('initial_quantity').notNull(),
}, (table) => [
  check('positive_price', sql`${table.unitPriceCents} > 0`),
  check('nonnegative_quantity', sql`${table.initialQuantity} >= 0`),
])

export const customers = pgTable('customers', {
  id: text().primaryKey(),
  name: text().notNull(),
})

export const simulations = pgTable('simulations', {
  id: uuid().primaryKey().defaultRandom(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
}, table => [
  check('valid_close_time', sql`${table.closedAt} >= ${table.startedAt}`),
  uniqueIndex('simulations_one_open').on(sql`(1)`).where(sql`${table.closedAt} IS NULL`),
])

export const inventory = pgTable('inventory', {
  simulationId: uuid('simulation_id').notNull().references(() => simulations.id),
  productId: text('product_id').notNull().references(() => products.id),
  quantity: integer().notNull(),
}, table => [
  primaryKey({ columns: [table.simulationId, table.productId] }),
  check('nonnegative_stock', sql`${table.quantity} >= 0`),
])
