import assert from 'node:assert/strict'
import test from 'node:test'
import { drizzle } from 'drizzle-orm/node-postgres'
import { seedCustomers, seedProducts } from '../../../src/db/catalog.ts'
import { customers, products } from '../../../src/db/schema.ts'
import { customerIds } from '../../../src/repository/customers.ts'
import { startPostgres } from '../postgres.ts'

test('migrate and seed an empty Commerce database', async t => {
  // Arrange a fresh PostgreSQL volume and compare rows by ID, regardless of insertion order.
  const { client, run } = await startPostgres(t)
  const db = drizzle(client)

  async function snapshot() {
    return {
      products: await db.select().from(products).orderBy(products.id),
      customers: await db.select().from(customers).orderBy(customers.id),
    }
  }

  // Repeat the migrations before seeding the catalog.
  run('migrate')
  run('migrate')
  run('seed')

  // Expect every catalog entry and customer to be persisted.
  const initial = await snapshot()
  assert.deepEqual(initial.products, seedProducts.toSorted((a, b) => a.id.localeCompare(b.id)))
  assert.deepEqual(initial.customers, seedCustomers.toSorted((a, b) => a.id.localeCompare(b.id)))

  // Automatic purchases use every seeded customer in stable ID order.
  assert.deepEqual(await customerIds(db), initial.customers.map(customer => customer.id))

  await t.test('repeating the seed preserves all rows', async () => {
    // Start with the populated database.
    const before = await snapshot()

    // Repeat the seed.
    run('seed')

    // Expect no duplicates or changed fields.
    assert.deepEqual(await snapshot(), before)
  })

  await t.test('seed restores edited and missing rows while keeping unrelated IDs', async () => {
    // Change managed data, remove a customer and add an unrelated one.
    await client.query(`
      UPDATE products SET initial_quantity = 0, unit_price_cents = 1, name = 'X', icon_path = '/x';
      UPDATE customers SET name = 'X' WHERE id = 'customer-001';
      DELETE FROM customers WHERE id = 'customer-002';
      INSERT INTO customers VALUES ('extra', 'Extra');
    `)

    // Restore the fixed data.
    run('seed')

    // Expect the initial values plus the unrelated customer.
    assert.deepEqual(await snapshot(), {
      products: initial.products,
      customers: [...initial.customers, { id: 'extra', name: 'Extra' }],
    })
  })
})
