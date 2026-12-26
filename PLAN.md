# ecommerce-simulator | Implementation plan

Build the application in an empty directory. [GOAL.md](GOAL.md) defines the product and its acceptance criteria. Create the workspace, application code, database schemas, seed data, assets, tests, and guides as part of the six steps below. Each step ends with a runnable system. Only introduce infrastructure when a step first uses it.

| Step | Build | Observable result |
| --- | --- | --- |
| 1 | Workspace, Commerce, GraphQL, and React simulator | Random orders reduce stock in a restartable demo. |
| 2 | Analytics service and generated REST client | The browser reads both services independently. |
| 3 | Scheduled SQL aggregation | Cumulative revenue changes in steps. |
| 4 | Transactional outbox and Kafka | A test consumer receives confirmed orders. |
| 5 | PyFlink and live charts | Cumulative and rolling sales respond to demand. |
| 6 | End-to-end verification and documentation | A new reader can run the demo twice and reconcile the totals. |

## Target architecture

The browser generates purchases and reads both APIs directly. Commerce owns confirmed orders. Analytics compares two independent calculations of the same sales.

```mermaid
flowchart TD
    Web["React dashboard and simulator"] -->|GraphQL| Commerce["Commerce"]
    Web -->|REST| Analytics["Analytics"]
    Commerce --> CDB[("Commerce DB")]
    Analytics -->|Periodic totals request| Commerce
    Analytics --> ADB[("Analytics DB")]
    CDB -->|Pending outbox rows| Relay["Commerce outbox relay"]
    Relay -->|OrderCreated| Kafka["Kafka"]
    Kafka --> Stream["PyFlink stream job"]
    Stream --> ADB
```

- **Batch.** A Node.js timer in Analytics requests a full SQL aggregate through an internal Commerce endpoint. Commerce executes the query against its own database. Analytics stores each snapshot and its cutoff time.
- **Stream.** Commerce commits the order and outbox row together. A polling relay publishes to Kafka. PyFlink processes events continuously and writes cumulative and rolling results to the Analytics database.
- **Display.** TanStack Query polls the two services about once per second. Polling controls screen refresh. The batch schedule and stream processing run independently.

## Stack and proposed layout

| Location | Responsibility and tooling |
| --- | --- |
| `apps/web/` | React, TypeScript, Vite, CSS, TanStack Query, Apache ECharts, graphql-request, GraphQL Code Generator, OpenAPI Generator with `typescript-fetch` |
| `apps/commerce/` | Node.js, TypeScript, Fastify, GraphQL Yoga, Drizzle, PostgreSQL, Confluent JavaScript client for Kafka |
| `apps/analytics/` | Node.js, TypeScript, Fastify REST API, OpenAPI, Drizzle, batch scheduler |
| `jobs/flink/` | Python, PyFlink DataStream API, Kafka source, JDBC sink, PostgreSQL driver, pytest |
| `contracts/events/` | Shared JSON Schema and example payload for `OrderCreated` |
| `compose.yaml` | PostgreSQL with separate databases and roles, single KRaft Kafka broker, Flink JobManager and TaskManager |
| `docs/en/`, `docs/ja/` | Matching learning guides linked from the READMEs |

Run the web app and Node.js services locally with pnpm workspaces. Keep Python, the JVM, and connector JARs inside Docker. Choose a supported Node.js LTS release and a compatible PostgreSQL release. Pin the runtime, package manager, dependencies, and container images. Verify the producer with Node.js in Step 4 and smoke-test the Flink connector versions together in Step 5. Keep one topic, `order-created`, with one partition and replication factor one for the local demo.

## Step 1 — Build the store and simulator from scratch

**Deliverable.** From a clean checkout, start PostgreSQL, initialize the store, and run two consecutive demos through the browser. This step needs only the web app and Commerce.

**Review workflow.** Merge 1.1–1.12 in order, one pull request per subsection. Each PR must be verifiable with only the preceding PRs in place. Include the relevant tests and scripts. Follow the [documentation rules](AGENTS.md#documentation) to decide whether the PR needs documentation changes. Apply the completion checks at the end of this plan and record the verification steps and results in the PR.

Use UTC timestamps and integer USD cents throughout storage, APIs, and events. Format currency in the browser. The sales views arrive in Steps 3 and 5.

### 1.1 Start the web app and Commerce

- Set up a private pnpm workspace in the existing Git repository with `apps/web` and `apps/commerce`. Add package manifests, a lockfile, TypeScript settings, a Node.js version file, ignore rules, and an environment template for local ports and database settings.
- Connect a Vite React app to Fastify with GraphQL Yoga. Allow local browser requests and expose a health endpoint.
- Add development, test, type check, and build scripts. Document prerequisites and startup in `README.md` and `README.ja.md`. Start the guide index at `docs/README.md`.

**Verify.** Install from the lockfile, start both apps, and reach Commerce from the browser. Run a health request test, type checks, and builds without a database.

### 1.2 Initialize PostgreSQL and seed the store

- Add PostgreSQL to Compose with persistent storage, a health check, and a Commerce database and role. Configure Drizzle and add scripts for database startup, migrations, and seeding.
- Create the first versioned migration for products and customers. Give both stable IDs and display names. Seed five original products with local icons, unit prices, and starting quantities, plus a fixed pool of fictional customers.

**Verify.** Migrate an empty database and run the seed twice. Check that IDs, counts, prices, and starting quantities remain unchanged and that the data survives a container restart.

### 1.3 Start and close simulations through GraphQL

- Migrate simulations and inventory. Store a unique simulation ID, start time, intake status, and closing time. Copy starting stock into one nonnegative inventory row per product and simulation.
- Add GraphQL mutations to start and close a run and queries for customer IDs and simulation-scoped inventory.

**Verify.** Through GraphQL against PostgreSQL, start a run, read all five products and the customer pool, then close it. Check the closing time and status. Start another run and verify a different ID and separate inventory rows with the original quantities.

### 1.4 Start a run and display inventory in the browser

- Add a GraphQL Code Generator script and execute typed operations with graphql-request. Use TanStack Query for polling and include the simulation ID in run-specific cache keys.
- Connect Start to Commerce. Show the five inventory cards with images, formatted prices, quantities, and stock bars. Explain how to recover when Commerce is unavailable.

**Verify.** Start a run against the real API and compare the displayed values with the seeded catalog. Test the unavailable-API state and confirm that regeneration produces no unexpected changes.

### 1.5 Commit orders and stock changes atomically

- Migrate orders and order items. Store the simulation, customer, request key, confirmation time, and total on each order. Enforce unique request keys within a simulation. Store the product, positive quantity, and unit price at confirmation on each line.
- Validate the open run, customer, and distinct positive order lines. Lock inventory rows in product ID order, check availability, and calculate totals from stored prices. Commit the order, items, and stock changes in one transaction.

**Verify.** Exercise the transaction directly against PostgreSQL before exposing the mutation. Check totals and rollback for invalid input or insufficient stock on one line. Race two purchases for the last unit and confirm exactly one succeeds and stock reaches zero.

### 1.6 Expose an idempotent order mutation

- Add the GraphQL purchase mutation. Reuse one key for all attempts at the same purchase. Serialize attempts with a transaction-scoped PostgreSQL advisory lock on the simulation ID and request key. Return the saved order for that pair even after closure or when the customer or items change.
- Trace a purchase from the mutation through inventory locking and commit in `docs/en/data-consistency.md` and `docs/ja/data-consistency.md`.

**Verify.** Send sequential and concurrent retries through GraphQL against PostgreSQL. Confirm one order ID and one stock deduction. Replay changed input and retry after closure. Reject new purchases after closure. Verify that another run can use the same key independently.

### 1.7 Query recent orders and order details

- Add simulation-scoped GraphQL queries for recent orders, newest first, and a single order with its line items. Fetch only summary fields for the list.

**Verify.** Create orders through the mutation in integration tests. Check ordering, customer, timestamps, quantities, saved unit prices, and totals. Confirm that another run cannot list or retrieve those orders, even with a known order ID.

### 1.8 Show live orders and inline order details

- Poll inventory and order summaries together. Show time, customer, and total. Preserve the scroll position when reading history. Fetch details separately for the latest order or the order pinned in React state.
- Teach the GraphQL concepts used in the code and tests, from schema and execution to errors, batching, code generation, and client caching. Compare list and detail operations in `docs/en/graphql.md` and `docs/ja/graphql.md`. Link to their implementations and tests.

**Verify.** Submit purchases from a test through GraphQL. Check that the list updates newest first and inventory falls. Select a row and verify its ID, timestamp, customer, products, quantities, unit prices, and total. Confirm new orders leave pinned details unchanged. Resume following the latest order.

### 1.9 Generate purchase candidates and delays

- Implement browser logic for choosing a random customer, distinct in-stock products, quantities, and the next delay. Keep selection and scheduling testable without sending requests.

**Initial tuning values.** Start with 200 customers, about 200 units per product, 1–3 products per order, 1–2 units per product, and at most 300 purchase attempts. Tune these values for legibility. Use deterministic clocks and random sources in tests only.

| Elapsed time | Random delay between attempts |
| --- | --- |
| 0–30 seconds | 1–2 seconds |
| 30–90 seconds | 0.2–0.8 seconds |
| 90–110 seconds | 1–2 seconds |
| From 110 seconds | Stop generating orders and finish pending work |

**Verify.** With a controlled clock and random source, check the delay ranges on both sides of each boundary, the attempt limit, and the case where no stock remains. Confirm that no purchase contains duplicate products or exceeds the observed stock.

### 1.10 Run and finish an unattended simulation

- Connect Start to the purchase generator and typed mutation. Use React state and timers to show status, elapsed time, and progress. Let Commerce decide whether a purchase succeeds when displayed stock is stale.
- Stop scheduling attempts, settle outstanding requests, then close intake. Show actionable errors for API failures and never report unfinished work as successful.

**Verify.** Run one demo unattended and compare confirmed orders with inventory changes. Hold a request open at the cutoff and check that no new attempts start and closure waits for it. Test failed closure and timer cleanup on unmount.

### 1.11 Restart without carrying over state

- Wire Restart to a new simulation ID and a fresh random sequence. Reset progress, order selection, and run-specific views. Cancel old timers and ignore late responses from the previous run.

**Verify.** Restart without resetting infrastructure. Check initial stock, empty history, and an empty detail section before the first new purchase. Deliver a delayed response from the first run and verify that it cannot change the second run or trigger extra purchases.

### 1.12 Verify two consecutive demos from a clean checkout

- Check both READMEs and the guide index for working links. Verify installation, database startup, migration, seeding, application startup, and shutdown from the READMEs. Record code generation, test, type check, and build results in the PR.
- Review the GraphQL and data consistency guides in both languages against the working code and tests.

**Verify.** Follow each language's instructions from a clean checkout. Run two consecutive demos without manual data changes or service restarts. For each product in each run, confirm that starting stock minus confirmed quantities equals remaining stock. Check fresh stock and empty history on restart. At the target desktop viewport, verify that only the order list scrolls and that details follow the latest order or stay pinned.

## Step 2 — Microservices and API contracts

**Deliverable.** Run Commerce and Analytics independently and read both from the browser.

- Create `apps/analytics` as a separate Fastify process with its own configuration, health check, Drizzle migrations, test suite, and startup command.
- Provision the Analytics database and role in the same PostgreSQL instance. Restrict each service to its own database. Only Commerce reads the order tables. Its internal endpoint returns a simulation-scoped count, revenue, and cutoff from a consistent snapshot.
- Define the Analytics REST contract in OpenAPI. Generate the web client with OpenAPI Generator's `typescript-fetch` target and wrap it in TanStack Query. Keep generated code reproducible from a documented command.
- Expose a current sales summary so the service boundary can be exercised before scheduling. Add history in Step 3. Extend the contract for streaming in Step 5.

**Verify.** Test an empty run, a populated run, and an unavailable Commerce API. Check that a failed request cannot replace valid totals with zero. Exercise the generated client against Analytics.

**Guide.** Add `microservices.md` and the first `architecture.md` diagram.

## Step 3 — Batch processing

**Deliverable.** Display a stepped cumulative sales chart from periodic SQL snapshots.

- Expose run ID, start time, and intake status through an internal Commerce endpoint. Have Analytics poll it for new and recently closed runs and request the Commerce aggregate about every 30 seconds. Guard against overlapping jobs. Run a final aggregate once Commerce has closed the run to new orders.
- Recompute totals from all confirmed orders in the run. Store snapshots by simulation and scheduled interval. Make retries replace the same snapshot without adding revenue twice.
- Return current and historical values through the generated client. Render actual update times, revenue, and count using Apache ECharts. Keep the last snapshot visible between runs of the scheduler.

**Verify.** Check empty intervals, repeated execution, slow requests, and final reconciliation against confirmed order rows. The batch line stays flat between completed snapshots.

**Guide.** Add `batch-processing.md` covering full recomputation, freshness, scheduling, retries, and the API boundary.

## Step 4 — Event-driven architecture

**Deliverable.** Publish a durable event for each confirmed purchase through a transactional outbox.

- Add the Kafka broker to Compose and provision the topic. Create the outbox migration with an event ID, unique order reference, JSON payload, creation time, and nullable publication time. Define a stable event ID, event type, simulation ID, order ID, event timestamp, order total, and line items. Publish the contract as JSON Schema and include a valid example.
- Insert the event into the Commerce outbox in the order transaction. Enforce one creation event per order. A rollback or idempotent replay must never create an extra event.
- Run a single non-overlapping relay inside Commerce. Read pending rows, publish JSON, and mark each row sent only after Kafka acknowledges it. Retry pending rows with the original event ID. Validate producer and consumer fixtures against the same schema.

**Verify.** Use a test consumer with real Kafka. Check rollback, replay, failed publication, and recovery. Simulate failure after acknowledgement but before marking a row sent. Expect possible duplicate delivery with the same ID.

**Guides.** Add `event-driven-architecture.md` covering Kafka topics, partitions, offsets, groups, retention, outbox delivery, and duplicates. Extend `data-consistency.md`.

## Step 5 — Stream processing

**Deliverable.** Compare two cumulative totals and see the last 10 seconds of sales change every second.

- Create a Docker image with Python, PyFlink, the JVM, Kafka and JDBC connectors, and the PostgreSQL driver. Add a JobManager and TaskManager to Compose. Verify that one event reaches an Analytics table before building the full job.
- Run one continuous PyFlink job. Read Kafka, validate events, assign event timestamps, and deduplicate by simulation and event ID before branching. Retain deduplication state across replay for the supported run lifetime.
- Maintain cumulative count and revenue keyed by simulation. Separately compute event-time sliding windows of 10 seconds with a one-second slide. Use half-open intervals and document allowed lateness.
- Write idempotent results via JDBC. Key window rows by simulation and window end. Prevent replayed cumulative snapshots from overwriting newer totals. Configure checkpoints and test restoration.
- Handle silence explicitly. Supply a progressing event-time watermark during idle periods under a documented lateness bound. A final watermark must advance past the last relevant window after all expected events arrive. Fill missing finalized empty windows with zero. Test this without sending synthetic orders.
- Overlay cumulative stream revenue on the stepped batch chart. Add the rolling revenue chart and the two last-10-second metrics. Keep all values scoped to the selected simulation.

**Verify.** Test duplicates, out-of-order timestamps, window boundaries, idle input, restart from a checkpoint, and a delayed prior-run event. Reproduce the two-purchase example in GOAL.md. Compare both final totals with Commerce independently.

**Guide.** Add `stream-processing.md` covering PyFlink, JobManager and TaskManager, keyed state, windows, watermarks, late events, and checkpoints. Update `architecture.md`.

## Step 6 — Integration and final review

**Deliverable.** A repeatable local demo that a new reader can run from either README.

- Exercise the complete path with PostgreSQL, Kafka, and PyFlink. Stop generating purchases, settle in-flight requests, close order intake, take the final batch, and verify outbox delivery, unique stream counts, revenue, and window expiry before declaring success. Use a bounded wait with a clear error if processing stalls.
- Restart without clearing Kafka, dropping databases, or restarting Flink. Check that old state cannot affect new stock, orders, charts, or completion. Document local cleanup separately.
- Check the dashboard at the documented desktop viewport. Verify internal order scrolling, order selection and automatic updates, readable chart labels, and the absence of page scrolling. Keep the final charts visible.
- Update both READMEs and the guide index. Document startup order, migrations, seeding, code generation, testing, and shutdown. Validate the instructions from a clean checkout.

**Verify.** Complete the checklist in GOAL.md, including two consecutive runs and the 1–3 minute target. Record any limitations in the relevant guides.

## Completion checks for every step

- Run affected unit and integration suites, type checks, builds, and applicable code generators. Verify that regeneration produces no unexpected changes.
- Create unit and integration suites alongside each package’s source tree. Test UI behavior in the component that owns it. Use Vitest and React Testing Library for the web app, the Node.js test runner for services, and pytest for Python. Cover handler branches with doubles and database-backed requests against PostgreSQL.
- When a learning guide changes, illustrate the concept with working code and tests. Explain representative failures, tradeoffs, and when an alternative would fit better. Keep fault injection in tests and diagrams.
