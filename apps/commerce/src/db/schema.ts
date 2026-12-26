import { sql } from 'drizzle-orm'
import { check, integer, pgTable, text } from 'drizzle-orm/pg-core'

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
