import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { customers, inventory, orderItems, orders, products, simulations } from '../db/schema.ts'

export type OrderRequest = {
  simulationId: string
  customerId: string
  requestKey: string
  items: readonly { productId: string; quantity: number }[]
}

export function orderRepository(db: NodePgDatabase) {
  return {
    async commit({ simulationId, customerId, requestKey, items }: OrderRequest) {
      // Match quantities by product ID because we lock stock in a different order than the request may use.
      const quantities = new Map(items.map(item => [item.productId, item.quantity]))

      return db.transaction(async tx => {
        // A shared lock lets other orders proceed but makes closeOpen wait for this transaction.
        const [run] = await tx.select({ id: simulations.id }).from(simulations)
          .where(and(eq(simulations.id, simulationId), isNull(simulations.closedAt)))
          .for('share')

        if (!run) throw new Error('Simulation is not open')

        // Reject unknown customers before locking any inventory.
        const [customer] = await tx.select({ id: customers.id }).from(customers)
          .where(eq(customers.id, customerId))

        if (!customer) throw new Error('Unknown customer')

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

        // The service rejects duplicate products, so each requested item must match one stock row.
        if (stock.length !== items.length) throw new Error('Unknown product')

        // Check every quantity and capture the catalog price before writing any part of the order.
        const lines = stock.map(({ productId, available, unitPriceCents }) => {
          const quantity = quantities.get(productId)!

          if (quantity > available) throw new Error('Insufficient stock')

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

        return order
      })
    },
  }
}

export type OrderRepository = ReturnType<typeof orderRepository>
