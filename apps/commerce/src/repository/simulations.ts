import { and, eq, isNull, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { inventory, products, simulations } from '../db/schema.ts'

export type Simulation = typeof simulations.$inferSelect

export const simulationIdPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

export function simulationRepository(db: NodePgDatabase) {
  return {
    async find(id: string): Promise<Simulation | undefined> {
      if (!simulationIdPattern.test(id)) return undefined

      const [run] = await db.select().from(simulations).where(eq(simulations.id, id))

      return run
    },

    async tryStart(): Promise<Simulation | undefined> {
      return db.transaction(async tx => {
        const { rows: [run] } = await tx.execute<{ id: string; startedAt: string }>(sql`
          INSERT INTO simulations DEFAULT VALUES
          ON CONFLICT ((1)) WHERE closed_at IS NULL DO NOTHING
          RETURNING id, started_at AS "startedAt"
        `)

        if (!run) {
          // READ COMMITTED gives this statement a fresh snapshot after a conflict.
          const [open] = await tx.select().from(simulations).where(isNull(simulations.closedAt))

          return open
        }

        await tx.insert(inventory).select(tx.select({
          simulationId: sql<string>`${run.id}::uuid`.as('simulation_id'),
          productId: products.id,
          quantity: products.initialQuantity,
        }).from(products))

        return { id: run.id, startedAt: new Date(run.startedAt), closedAt: null }
      }, { isolationLevel: 'read committed' })
    },

    async closeOpen(id: string): Promise<Simulation | undefined> {
      if (!simulationIdPattern.test(id)) return undefined

      const [closed] = await db.update(simulations)
        .set({ closedAt: sql`clock_timestamp()` })
        .where(and(eq(simulations.id, id), isNull(simulations.closedAt)))
        .returning()

      return closed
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
