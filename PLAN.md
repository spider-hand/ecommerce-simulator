# EC Architecture Playground | Implementation plan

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

### 1.1 Initialize the workspace

- Initialize Git and a private pnpm workspace with `apps/web` and `apps/commerce`. Create package manifests, a lockfile, TypeScript settings, a Node.js version file, ignore rules, and an environment template with local ports and database settings.
- Create the Vite React app and a Fastify server with GraphQL Yoga. Configure browser access to the local API. Add a health endpoint and a minimal request test.
- Create a Compose file for PostgreSQL with a health check and persistent storage. Provision a Commerce database and role. Configure Drizzle and commit the first versioned migration.
- Document installation prerequisites and provide scripts for database startup, migration, seeding, code generation, development, testing, type checking, and builds. Write `README.md`, `README.ja.md`, and a guide index at `docs/README.md` with working instructions for this step.

### 1.2 Define data and ordering rules

| Entity | Required data and constraints |
| --- | --- |
| Products and customers | Stable IDs, display names, product images, unit prices, and starting stock |
| Simulations | Unique ID, start time, order intake status, and closing time |
| Inventory | One nonnegative quantity per simulation and product |
| Orders | Simulation, customer, unique request key within the run, confirmation time, and total |
| Order items | Order, product, positive quantity, and unit price at confirmation |

- Create a small original catalog with local icons and a fixed list of fictional customers. Make seed initialization repeatable. Copy initial stock into a new run when it starts.
- Use UTC timestamps and integer USD cents throughout storage, APIs, and events. Format currency in the browser.
- For each purchase, validate the open run, customer, and distinct positive order lines. Lock inventory rows in product ID order, check availability, compute totals from stored prices, and commit the order, items, and stock changes together. Roll back on failure.
- Use one idempotency key per purchase. Return the saved order for a retry with identical input and reject conflicting reuse. Make concurrent retries safe with a database uniqueness constraint.

### 1.3 Connect the browser to Commerce

- Define the GraphQL schema and resolvers for starting and closing a simulation, creating an order, and querying inventory, customer IDs, recent orders, and order details. Scope order and inventory access by simulation ID.
- Write typed operations with GraphQL Code Generator and execute them through graphql-request. Use TanStack Query for polling and run-specific cache keys. Use React state and timers for the simulator and order modal.
- Build the controls, inventory cards, and live order list from GOAL.md. Add the two sales views in Steps 3 and 5. Show actionable errors if the API is unavailable.
- Generate random customers, products, quantities, and delays in the browser. Select distinct products with available stock. Commerce remains authoritative when the browser sees stale inventory.
- Stop timers, settle outstanding requests, then close the run to new orders. Ignore stale responses after restart.

**Initial tuning values.** Start with 200 customers, about 200 units per product, 1–3 products per order, 1–2 units per product, and at most 300 purchase attempts. Tune these values for legibility. Use deterministic clocks and random sources in tests only.

| Elapsed time | Random delay between attempts |
| --- | --- |
| 0–30 seconds | 1–2 seconds |
| 30–90 seconds | 0.2–0.8 seconds |
| 90–110 seconds | 1–2 seconds |
| From 110 seconds | Stop generating orders and finish pending work |

**Verify.** Start two consecutive demos. Confirm that the second starts with fresh stock and empty history. Exercise concurrent purchases of the last unit, retries, totals, the order modal, and timer cleanup.

**Guides.** Create `graphql.md` and `data-consistency.md` in both language directories. Trace one purchase from the mutation through stock locking and contrast the order list query with the detail query.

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
- Check the dashboard at the documented desktop viewport. Verify internal order scrolling, modal access, readable chart labels, and the absence of page scrolling. Keep the final charts visible.
- Update both READMEs and the guide index. Document startup order, migrations, seeding, code generation, testing, and shutdown. Validate the instructions from a clean checkout.

**Verify.** Complete the checklist in GOAL.md, including two consecutive runs and the 1–3 minute target. Record any limitations in the relevant guides.

## Completion checks for every step

- Run affected unit and integration suites, type checks, builds, and applicable code generators. Verify that regeneration produces no unexpected changes.
- Create unit and integration suites alongside each package’s source tree. Test UI behavior in the component that owns it. Use Vitest and React Testing Library for the web app, the Node.js test runner for services, and pytest for Python. Cover handler branches with doubles and database-backed requests against PostgreSQL.
- Keep the English and Japanese guides in sync. Link to working code and tests, explain the reason for each design choice, and describe representative failures and alternatives. Keep fault injection in tests and diagrams.
- Document consequential design choices alongside the relevant guide. Explain what the chosen approach costs and which alternative the reader might prefer in a different setting.
