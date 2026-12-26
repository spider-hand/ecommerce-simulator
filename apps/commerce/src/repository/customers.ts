import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { customers } from '../db/schema.ts'

export async function customerIds(db: NodePgDatabase) {
  const rows = await db.select({ id: customers.id }).from(customers).orderBy(customers.id)

  return rows.map(row => row.id)
}
