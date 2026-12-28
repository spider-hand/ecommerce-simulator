import { and, eq, isNull, lte, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { inventory, products, simulations } from '../db/schema.ts'
import { uuidPattern } from '../utils/uuid.ts'

export type Simulation = typeof simulations.$inferSelect

async function closeOpenRun(db: NodePgDatabase, id: string): Promise<Simulation | undefined> {
  const [closed] = await db.update(simulations)
    .set({ closedAt: sql`clock_timestamp()` })
    .where(and(eq(simulations.id, id), isNull(simulations.closedAt)))
    .returning()

  return closed
}

async function initializeInventory(tx: NodePgDatabase, simulationId: string) {
  await tx.insert(inventory).select(tx.select({
    simulationId: sql<string>`${simulationId}::uuid`.as('simulation_id'),
    productId: products.id,
    quantity: products.initialQuantity,
  }).from(products))
}

export function simulationRepository(db: NodePgDatabase) {
  return {
    async find(id: string): Promise<Simulation | undefined> {
      if (!uuidPattern.test(id)) return undefined

      const [run] = await db.select().from(simulations).where(eq(simulations.id, id))

      return run
    },

    async current(): Promise<Simulation | undefined> {
      const [run] = await db.select().from(simulations).where(isNull(simulations.closedAt))

      return run
    },

    async restock() {
      await db.transaction(async tx => {
        // Serialize the short stock check with purchases and Restart.
        const [run] = await tx.select({ id: simulations.id }).from(simulations)
          .where(isNull(simulations.closedAt)).for('update')

        if (!run) return

        await tx.update(inventory)
          .set({ quantity: products.initialQuantity })
          .from(products)
          .where(and(
            eq(inventory.simulationId, run.id),
            eq(inventory.productId, products.id),
            lte(inventory.quantity, 30),
          ))
      })
    },

    async tryStart(): Promise<Simulation | undefined> {
      return db.transaction(async tx => {
        const [run] = await tx.insert(simulations).values({}).onConflictDoNothing().returning()

        if (!run) {
          // READ COMMITTED gives this statement a fresh snapshot after a conflict.
          const [open] = await tx.select().from(simulations).where(isNull(simulations.closedAt))

          return open
        }

        await initializeInventory(tx, run.id)

        return run
      }, { isolationLevel: 'read committed' })
    },

    async restart(id: string): Promise<Simulation | undefined> {
      if (!uuidPattern.test(id)) return undefined

      return db.transaction(async tx => {
        // A stale retry must never close the replacement run.
        const closed = await closeOpenRun(tx, id)

        if (!closed) return undefined

        const [run] = await tx.insert(simulations).values({}).returning()

        await initializeInventory(tx, run.id)

        return run
      })
    },

    async closeOpen(id: string): Promise<Simulation | undefined> {
      if (!uuidPattern.test(id)) return undefined

      return closeOpenRun(db, id)
    },

    async inventory(id: string) {
      return db.select({ product: products, quantity: inventory.quantity })
        .from(inventory)
        .innerJoin(products, eq(inventory.productId, products.id))
        .where(eq(inventory.simulationId, id))
        .orderBy(products.id)
    },
  }
}

export type SimulationRepository = ReturnType<typeof simulationRepository>
