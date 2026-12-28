import { sql } from 'drizzle-orm'
import { check, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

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

export const orders = pgTable('orders', {
  id: uuid().primaryKey().defaultRandom(),
  simulationId: uuid('simulation_id').notNull().references(() => simulations.id),
  customerId: text('customer_id').notNull().references(() => customers.id),
  requestKey: text('request_key').notNull(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  totalCents: integer('total_cents').notNull(),
}, table => [
  uniqueIndex('orders_simulation_request').on(table.simulationId, table.requestKey),
  index('orders_simulation_confirmed_at_idx')
    .on(table.simulationId, table.confirmedAt.desc().nullsFirst(), table.id.desc().nullsFirst()),
  check('positive_order_total', sql`${table.totalCents} > 0`),
])

export const orderItems = pgTable('order_items', {
  orderId: uuid('order_id').notNull().references(() => orders.id),
  productId: text('product_id').notNull().references(() => products.id),
  quantity: integer().notNull(),
  unitPriceCents: integer('unit_price_cents').notNull(),
}, table => [
  primaryKey({ columns: [table.orderId, table.productId] }),
  check('positive_item_quantity', sql`${table.quantity} > 0`),
  check('positive_item_price', sql`${table.unitPriceCents} > 0`),
])

export const outbox = pgTable('outbox', {
  orderId: uuid('order_id').primaryKey().references(() => orders.id),
  payload: jsonb().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
}, table => [
  index('outbox_pending_idx').on(table.createdAt, table.orderId).where(sql`${table.publishedAt} IS NULL`),
])
