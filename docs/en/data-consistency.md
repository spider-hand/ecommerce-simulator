# Keeping retries and concurrent purchases consistent

A store sells its last mouse. The database commits the sale, but the buyer loses the response. If the retry checks stock first, it reports a shortage to the buyer who just bought the mouse.

## Give each purchase a stable identity

The caller generates a fresh `requestKey` for each purchase and keeps it across retries. The [GraphQL mutation](../../apps/commerce/src/graphql/orders.graphql) accepts the key in its input. The [order service](../../apps/commerce/src/service/orders.ts) rejects blank keys.

| Request in the same simulation | Result |
| --- | --- |
| First purchase with key A | Save order O and deduct stock once. |
| Retry A after intake closes | Return O, even if stock is now zero. |
| Reuse A for another customer or product | Return O with its original customer and total. |
| Purchase the same items with key B | Check intake and stock for a new order. |

A new simulation has its own keys. This simulator trusts callers to keep keys distinct. In a multi-user service, authorize access before returning a saved response. If accidental key reuse must be detected, store and compare a fingerprint of the original input.

## Serialize attempts before checking stock

The [order transaction](../../apps/commerce/src/repository/orders.ts) takes a PostgreSQL transaction-level advisory lock derived from the simulation ID and key. This works even before an order row exists. All writers must follow the same locking convention.

1. The first attempt takes the lock. [A concurrent retry](../../apps/commerce/tests/integration/graphql/orders.test.ts) waits.
2. The first attempt finds no order, locks the open simulation for sharing and locks inventory rows for update in product ID order. This order reduces deadlock risk when carts overlap.
3. It saves the order, line prices and stock deductions in one transaction. Commit releases the locks.
4. The retry acquires the lock and looks up the order in a **separate statement**. Under READ COMMITTED, that statement gets a fresh snapshot and can see the previous commit. The retry returns O before validating new lines or checking intake.

[If the first attempt rolls back](../../apps/commerce/tests/integration/repository/orders.test.ts), the retry can make a new purchase. A hash collision can make unrelated requests wait, but the lookup and [unique index](../../apps/commerce/src/db/schema.ts) both use the original pair of values. A unique index alone stops duplicate inserts but does not return the saved confirmation.
