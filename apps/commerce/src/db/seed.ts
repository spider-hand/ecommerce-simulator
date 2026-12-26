import { sql } from 'drizzle-orm'
import { seedCustomers, seedProducts } from './catalog.ts'
import { withDatabase } from './connection.ts'
import { customers, products } from './schema.ts'

await withDatabase(db => db.transaction(async tx => {
  await tx.insert(products).values(seedProducts).onConflictDoUpdate({
    target: products.id,
    set: {
      name: sql`excluded.name`,
      iconPath: sql`excluded.icon_path`,
      unitPriceCents: sql`excluded.unit_price_cents`,
      initialQuantity: sql`excluded.initial_quantity`,
    },
  })

  await tx.insert(customers).values(seedCustomers).onConflictDoUpdate({
    target: customers.id,
    set: { name: sql`excluded.name` },
  })
}))
