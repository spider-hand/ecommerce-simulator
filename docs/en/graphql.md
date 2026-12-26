# GraphQL from schema to screen

A library catalog needs a list of titles and authors. A comparison view needs two specific books side by side. How much server work does each new view require?

GraphQL defines a query language for APIs and rules for executing those queries. The server publishes **which fields you can follow from each type**. The client specifies **which fields to include in this result**. When the schema already exposes the relationships you need, you can change the selection for each view.

[日本語](../ja/graphql.md) · [All guides](../README.md)

1. [Reading a schema](#reading-a-schema)
2. [Selection sets and responses](#selection-sets-and-responses)
3. [Variables and reusable selections](#variables-and-reusable-selections)
4. [Input types and mutations](#input-types-and-mutations)
5. [From request to execution](#from-request-to-execution)
6. [Errors and partial results](#errors-and-partial-results)
7. [N+1 and batching](#the-cost-of-related-data)
8. [Type generation and caching](#type-generation-and-caching)
9. [Checking the implementation](#checking-the-implementation)

## Reading a schema

A REST service might include authors in `GET /books` or offer an option to expand related resources. GraphQL provides a common syntax for following relationships and choosing fields. You can use the published schema to work out which operations are valid without knowing the HTTP routes or database tables behind them.

Here is a library catalog in Schema Definition Language (SDL).

```graphql
type Query {
  book(id: ID!): Book
  books(first: Int = 10): [Book!]!
}

type Book {
  id: ID!
  title: String!
  author: Author
}

type Author {
  id: ID!
  name: String!
  books: [Book!]!
}
```

`Query` is the starting object type for reads. Read `book(id: ID!): Book` as “supply one identifier and get a book or null.” If you omit `first` on `books`, its default is 10. The API implementation decides how to enforce that limit.

Following `Book.author` and then `Author.books` takes you back to the same type. That is the graph. The client supplies a finite selection, so a cycle in the schema does not produce an endless response.

### Values and nullability

A scalar is a value with no selectable child fields. The built-in scalars are `String`, `Boolean`, `Int`, `Float` and `ID`. An `Int` is a signed 32-bit integer. An `ID` represents an identifier and serializes as a string. The application checks its format and enforces access rules.

A `!` makes the preceding type non-null. You can apply it independently to a list and to its elements.

| Return type | Null list | Null entry | Empty list |
| --- | --- | --- | --- |
| `[Book]` | Yes | Yes | Yes |
| `[Book!]` | Yes | No | Yes |
| `[Book]!` | No | Yes | Yes |
| `[Book!]!` | No | No | Yes |

In this design, an empty catalog returns `[]` for `books`. A missing book can produce `null` for `book`. Nullability also determines how much of a result survives a failure.

To split the schema across files, you can add a field with `extend type Book { isbn: String }`. Clients see the combined type. The server separately defines how to obtain each value.

## Selection sets and responses

Before reading the result, predict where an array will appear in this operation.

```graphql
query Shelf($count: Int = 2) {
  books(first: $count) {
    title
    author { name }
  }
}
```

The fields inside braces form a **selection set**. Select child fields on objects and end each path at a scalar or enum. The schema tells you that `books` returns a list. The same selection applies to every element.

```json
{
  "data": {
    "books": [
      { "title": "Low Tide", "author": { "name": "Mina" } },
      { "title": "Night Train", "author": null }
    ]
  }
}
```

Selecting `author` gives you only the fields you requested, here just `name`. The second book has no known author. The selected `author` key is present with a null value.

To show other works by each author, try `author { name books { title } }`. This adds a nested array under each author. Deeper selections may also increase the work on the server.

## Variables and reusable selections

`Shelf` names the operation, `$count` is a variable supplied at execution time, and `first` is a field argument. Omit the variable and its default of 2 goes to `first`. Remove the entire argument and the schema default of 10 applies. Passing an explicit `null` is different from omitting the variable. Here it supplies null to `first`.

A comparison view needs the same field twice with different arguments.

```graphql
query Compare($left: ID!, $right: ID!, $withAuthor: Boolean!) {
  a: book(id: $left) { ...Card }
  b: book(id: $right) { ...Card }
}

fragment Card on Book {
  id
  title
  author @include(if: $withAuthor) { name }
}
```

Supply the variables separately from the document.

```json
{ "left": "b1", "right": "b2", "withAuthor": false }
```

The result has this shape.

```json
{
  "data": {
    "a": { "id": "b1", "title": "Low Tide" },
    "b": { "id": "b2", "title": "Night Train" }
  }
}
```

- **Aliases** `a` and `b` name the result keys. Remove both aliases and validation fails because the same key, `book`, would have conflicting arguments.
- The **fragment** `Card` groups selections that apply to `Book`. Spreading `...Card` expands its fields in place without adding a Card key.
- The **directive** `@include` includes a field only when its condition is true. `@skip` excludes a field when true. The example omits the `author` key entirely. Compare that with `"author": null` in the previous result.

## Input types and mutations

To record a loan, add these definitions to the library schema.

```graphql
scalar DateTime

enum LoanStatus { ACTIVE RETURNED }

input BorrowInput {
  bookId: ID!
  readerId: ID!
}

type Loan {
  book: Book!
  status: LoanStatus!
  dueAt: DateTime!
}

type Mutation {
  borrow(input: BorrowInput!): Loan!
}
```

An `input` describes an object the caller supplies. Inputs can contain scalars, enums, input objects and lists of those types. The output type `Loan` lets readers follow a relationship to a book. Limiting the input to book and reader IDs leaves the loan status and due date under server control.

An `enum` lists possible values. `DateTime` is a custom scalar. Its name alone says nothing about the date format. The server specifies how to serialize results and, if used in inputs, which values to accept and how to parse them.

```graphql
mutation Borrow($input: BorrowInput!) {
  borrow(input: $input) {
    book { title }
    dueAt
  }
}
```

With `{"input":{"bookId":"b1","readerId":"r7"}}` as variables, the response contains the borrowed book's title and due date. Omitting `dueAt` from the selection still requires the server to determine the due date. The selection controls what the caller receives.

Top-level fields within a mutation execute in order. Separate requests can still race, and earlier writes can survive a later failure. Competing claims on the last copy need database constraints or transactions. Retrying a request safely requires an idempotency strategy.

## From request to execution

A common HTTP transport sends a JSON POST body with `query` for the document and `variables` for its inputs. If a document contains several operations, `operationName` selects one. Even a mutation goes in the `query` property. The transport layer handles URLs, authentication and CORS.

1. **Parsing** turns the document into a structured representation. A missing closing brace fails here.
2. **Validation** checks the document against the schema. An unknown field or an `author` selection with no child fields fails here.
3. **Operation selection and variable coercion** determine what to run and prepare typed inputs. A missing required variable fails before execution.
4. **Execution** resolves selected fields and completes the result according to their return types.

### What a resolver receives

A resolver supplies the value of a field. Here is a JavaScript example.

```js
const resolvers = {
  Query: {
    book: (_, { id }, context) => context.catalog.findBook(id),
  },

  Book: {
    author: (book, _, context) =>
      book.authorId == null ? null : context.authors.load(book.authorId),
  },
}
```

| Argument | Purpose |
| --- | --- |
| Parent value | For `Book.author`, the book returned by the preceding step. The internal `authorId` need not appear in the public schema. |
| Arguments | Values supplied to a field such as `book(id: ...)`. The example uses `_` for an unused parameter. |
| Context | Shared request information such as the authenticated reader and data loaders. |
| Execution information | Field name, response path, return type and other metadata. The example omits this parameter. |

The default JavaScript resolver can read a property with the same name on the parent, so simple fields such as `title` often need no custom function. Children resolve once their parent value is available. Independent siblings can run concurrently. The order in which asynchronous work finishes does not determine the response keys.

## Errors and partial results

A request rejected before execution has `errors` and no `data` key. When a field fails during execution, a response can carry both usable data and errors.

Imagine that only the first book's author name fails to load in `Shelf`.

```json
{
  "data": {
    "books": [
      { "title": "Low Tide", "author": null },
      { "title": "Night Train", "author": null }
    ]
  },
  "errors": [{
    "message": "Author lookup failed",
    "path": ["books", 0, "author", "name"],
    "extensions": { "code": "UPSTREAM_ERROR" }
  }]
}
```

Both books have a null `author`. The index `0` in `errors[].path` tells us that only the first book encountered an error. Aliases also appear in the path. The API defines its own categories in `extensions.code`.

**A failure propagates to the nearest position that permits null.** Because `name: String!` cannot be null, `author: Author` becomes null. Changing the type changes how far the failure travels.

| Type change | Effect of a failed author name |
| --- | --- |
| Original schema | Only the author becomes null. The title survives. |
| `author: Author!` and `books: [Book]!` | The affected book becomes null. Other books survive. |
| `author: Author!` and `books: [Book!]!` | The list and its root field fail, leaving `data` equal to null. |

More non-null fields reduce the checks a client needs after a successful read. Choose boundaries according to what should remain usable during an outage. HTTP status alone cannot tell you whether the operation partially succeeded. Check how the client library handles responses containing errors.

## The cost of related data

Reading 100 books in one query and then looking up each author separately can take 101 reads. This is the N+1 problem. One HTTP request can trigger many database calls depending on how the resolvers work.

If the data source accepts several author IDs together, you can create the earlier `context.authors` like this.

```js
const authors = new DataLoader(async ids => {
  const rows = await catalog.findAuthors(ids)
  const byId = new Map(rows.map(row => [row.id, row]))

  return ids.map(id => byId.get(id) ?? null)
})
```

DataLoader batches loads scheduled together. For keys `[A, B, A]`, the default cache reduces the lookup to `[A, B]`. If storage returns only B, the batch function must still return `[null, B]`. Matching the length and order of the keys keeps authors attached to the right books.

When all keys arrive together, two reads can cover both books and authors. Awaiting each load in a loop can split the batch. A fresh loader per request helps keep results separate across users and avoids retaining stale values between requests.

Batching reduces calls, but a selection such as `books → author → books` can still return many records. Bound large results with pagination and limits. Selecting fewer fields can shrink the response, though the database may still read the same columns.

## Type generation and caching

### Schema types and operation types

`Book` describes available fields. A `Shelf` result has no book ID, while a `Compare` result includes one. A comparison may omit the author entirely or include a null author. Handwriting a single client type from the schema can hide these differences.

GraphQL Code Generator can derive variable and result types from the schema and operation documents. A `TypedDocumentNode` associates a parsed operation with both types. A compatible client can infer inputs and results at the call site. Mapping a custom scalar to a TypeScript `string` still leaves runtime date conversion to the application.

### Deciding which reads to combine

| Situation | Design option | Tradeoff |
| --- | --- | --- |
| Titles and authors always appear together | Select both in one operation | Saves a round trip, but a slow field can delay the result. |
| Only a selected book needs loan history | Fetch history separately by book ID | Avoids unused data at the cost of another request on selection. |
| Only availability changes frequently | Poll only the changing fields | The polling interval determines how stale the display can get. |

A single operation does not guarantee that all reads share a database snapshot. Enforce stricter consistency at the data source when needed.

Client caches reuse results across requests. If a filter or a change of user affects the result, account for it in the cache key or cache lifetime. After a loan, refresh affected lists or update them with the confirmed response.

Polling repeats a Query on a client timer. A Subscription lets the server produce successive results in response to events. Choose based on acceptable delay, update frequency and the cost of maintaining a connection.

## Checking the implementation

Apply the library examples to orders in the simulator.

- **Selection and cost.** Compare calls in the [order resolvers](../../apps/commerce/src/graphql/orders.ts) and [unit tests](../../apps/commerce/tests/unit/graphql/schema.test.ts) when selecting only `id` and `totalCents` versus adding customer names and items.
- **Error propagation.** Follow the [order](../../apps/commerce/src/graphql/orders.graphql) and [simulation](../../apps/commerce/src/graphql/simulations.graphql) types to see why `orders(limit: -1)` can affect inventory. A negative number is a valid Int, but the resolver rejects it.
- **List and detail.** The [operations](../../apps/web/src/graphql/simulation.graphql) group inventory with order summaries and fetch details separately. The [list](../../apps/web/src/hooks/useSimulation.ts) refreshes every second. The [detail hook](../../apps/web/src/hooks/useOrder.ts) reuses data by run and order ID. The [integration test](../../apps/web/tests/integration/App.test.ts) shows the list advancing while a receipt stays pinned.
- **Write consistency.** See [transactions and retries](data-consistency.md) for how the store returns the same order when a purchase is retried.
