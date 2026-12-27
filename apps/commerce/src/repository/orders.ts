import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { customers, inventory, orderItems, orders, outbox, products, simulations } from '../db/schema.ts'
import { orderQuantities, PurchaseError, type OrderRequest } from '../domain/orders.ts'
import { uuidPattern } from '../utils/uuid.ts'

export function orderRepository(db: NodePgDatabase) {
  return {
    async list(simulationId: string, limit?: number) {
      const query = db.select().from(orders)
        .where(eq(orders.simulationId, simulationId))
        .orderBy(desc(orders.confirmedAt), desc(orders.id))

      return limit === undefined ? query : query.limit(limit)
    },

    async find(simulationId: string, id: string) {
      if (!uuidPattern.test(id)) return undefined

      const [order] = await db.select().from(orders)
        .where(and(eq(orders.simulationId, simulationId), eq(orders.id, id)))

      return order
    },

    async customerNames(ids: readonly string[]) {
      return db.select({ id: customers.id, name: customers.name }).from(customers)
        .where(inArray(customers.id, ids))
    },

    async items(orderIds: readonly string[]) {
      return db.select({
        orderId: orderItems.orderId,
        productId: orderItems.productId,
        productName: products.name,
        quantity: orderItems.quantity,
        unitPriceCents: orderItems.unitPriceCents,
      }).from(orderItems)
        .innerJoin(products, eq(products.id, orderItems.productId))
        .where(inArray(orderItems.orderId, orderIds))
        .orderBy(orderItems.productId)
    },

    async commit({ simulationId, customerId, requestKey, items }: OrderRequest) {
      if (!uuidPattern.test(simulationId)) throw new PurchaseError('Simulation is not open')

      return db.transaction(async tx => {
        // Canonicalize the UUID before hashing. A hash collision only makes unrelated requests wait.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(
          hashtextextended(${simulationId}::uuid::text || ':' || ${requestKey}::text, 0)
        )`)

        // A separate statement sees the previous holder's commit under READ COMMITTED.
        const [saved] = await tx.select().from(orders)
          .where(and(eq(orders.simulationId, simulationId), eq(orders.requestKey, requestKey)))

        if (saved) return saved

        const quantities = orderQuantities(items)

        // A shared lock lets other orders proceed but makes closeOpen wait for this transaction.
        const [run] = await tx.select({ id: simulations.id }).from(simulations)
          .where(and(eq(simulations.id, simulationId), isNull(simulations.closedAt)))
          .for('share')

        if (!run) throw new PurchaseError('Simulation is not open')

        // Reject unknown customers before locking any inventory.
        const [customer] = await tx.select({ id: customers.id }).from(customers)
          .where(eq(customers.id, customerId))

        if (!customer) throw new PurchaseError('Unknown customer')

        // Lock only inventory rows, always in product ID order to avoid deadlocks between purchases.
        const stock = await tx.select({
          productId: inventory.productId,
          available: inventory.quantity,
          unitPriceCents: products.unitPriceCents,
        }).from(inventory)
          .innerJoin(products, eq(products.id, inventory.productId))
          .where(and(eq(inventory.simulationId, simulationId), inArray(inventory.productId, [...quantities.keys()])))
          .orderBy(inventory.productId)
          .for('update', { of: inventory })

        // orderQuantities rejects duplicate products, so each requested item must match one stock row.
        if (stock.length !== items.length) throw new PurchaseError('Unknown product')

        // Check every quantity and capture the catalog price before writing any part of the order.
        const lines = stock.map(({ productId, available, unitPriceCents }) => {
          const quantity = quantities.get(productId)!

          if (quantity > available) throw new PurchaseError('Insufficient stock', 'INSUFFICIENT_STOCK')

          return { productId, quantity, unitPriceCents }
        })

        // Calculate the total from the same prices we save on the order items.
        const totalCents = lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0)

        // Insert the order first so each item can reference its generated ID.
        const [order] = await tx.insert(orders)
          .values({ simulationId, customerId, requestKey, totalCents })
          .returning()

        await tx.insert(orderItems).values(lines.map(line => ({ orderId: order.id, ...line })))

        // The rows remain locked. A failed deduction rolls back the order, items and earlier deductions.
        for (const line of lines) {
          await tx.update(inventory)
            .set({ quantity: sql`${inventory.quantity} - ${line.quantity}` })
            .where(and(eq(inventory.simulationId, simulationId), eq(inventory.productId, line.productId)))
        }

        await tx.insert(outbox).values({
          orderId: order.id,
          payload: {
            eventType: 'OrderCreated',
            simulationId: order.simulationId,
            orderId: order.id,
            confirmedAt: order.confirmedAt.toISOString(),
            totalCents: order.totalCents,
            items: lines,
          },
        })

        return order
      }, { isolationLevel: 'read committed' })
    },
  }
}

export type OrderRepository = ReturnType<typeof orderRepository>
