# ecommerce-simulator | Implementation plan

Build the application in an empty directory. [GOAL.md](GOAL.md) defines the product and its acceptance criteria. Create the workspace, application code, database schemas, seed data, assets, and tests as part of the five steps below. Each step ends with a runnable system. Only introduce infrastructure when a step first uses it.

| Step | Build | Observable result |
| --- | --- | --- |
| 1 | Workspace, Commerce, GraphQL, and React simulator | Random orders reduce stock in a restartable demo. |
| 2 | Analytics service and generated REST client | The browser reads both services independently. |
| 3 | Transactional outbox and Kafka | A test consumer receives confirmed orders. |
| 4 | PyFlink and live charts | Three sales charts and a best-seller ranking update during the run. |
| 5 | End-to-end verification and documentation | A new reader can run the demo twice and reconcile the totals. |

## Target architecture

The browser generates purchases and reads both APIs directly. Commerce owns confirmed orders. Analytics serves revenue and order counts both per second and as running totals. It also serves the latest best-seller ranking.

```mermaid
flowchart TD
    Web["React dashboard and simulator"] -->|GraphQL| Commerce["Commerce"]
    Web -->|REST| Analytics["Analytics"]
    Commerce --> CDB[("Commerce DB")]
    Analytics --> ADB[("Analytics DB")]
    CDB -->|Pending outbox rows| Relay["Commerce outbox relay"]
    Relay -->|OrderCreated| Kafka["Kafka"]
    Kafka --> Stream["PyFlink stream job"]
    Stream --> ADB
```

- **Stream.** Commerce commits the order and outbox row together. A polling relay publishes to Kafka. PyFlink writes per-second sales and the latest product quantities to the Analytics database. Analytics calculates cumulative revenue and order count in PostgreSQL when reading sales.
- **Display.** TanStack Query polls the two services about once per second. Polling controls screen refresh. PyFlink processes events independently of browser refreshes.

## Stack and proposed layout

| Location | Responsibility and tooling |
| --- | --- |
| `apps/web/` | React, TypeScript, Vite, CSS, TanStack Query, Apache ECharts, graphql-request, GraphQL Code Generator, OpenAPI Generator with `typescript-fetch` |
| `apps/commerce/` | Node.js, TypeScript, Fastify, GraphQL Yoga, Drizzle, PostgreSQL, Confluent JavaScript client for Kafka |
| `apps/analytics/` | Node.js, TypeScript, Fastify REST API, OpenAPI, Drizzle, PostgreSQL |
| `apps/flink/` | Python, PyFlink DataStream API, Kafka source, JDBC sink, PostgreSQL driver, pytest |
| `apps/commerce/src/events/` | Shared JSON Schema and example payload for `OrderCreated` |
| `compose.yaml` | Web, Commerce, Analytics, PostgreSQL with separate databases and roles, single KRaft Kafka broker, Flink JobManager and TaskManager |

Run the demo with Make and Docker Compose. Build the web app and Node.js services from the pnpm workspace inside Docker. Keep Python, the JVM, and connector JARs inside Docker. Choose a supported Node.js LTS release and a compatible PostgreSQL release. Pin the runtime, package manager, dependencies, and container images. Verify the producer with Node.js in Step 3 and smoke-test the Flink connector versions together in Step 4. Keep one topic, `order-created`, with one partition and replication factor one for the local demo.

## Step 1 — Build the store and simulator from scratch

**Deliverable.** From a clean checkout, start PostgreSQL, initialize the store, and run two consecutive demos through the browser. This step needs only the web app and Commerce.

**Review workflow.** Merge 1.1–1.12 in order, one pull request per subsection. Each PR must be verifiable with only the preceding PRs in place. Include the relevant tests and scripts. Follow the [documentation rules](AGENTS.md#documentation) to decide whether the PR needs documentation changes. Apply the completion checks at the end of this plan and record the verification steps and results in the PR.

Use UTC timestamps and integer USD cents throughout storage, APIs, and events. Format currency in the browser. Live sales charts arrive in Step 4.

### 1.1 Start the web app and Commerce

- Set up a private pnpm workspace in the existing Git repository with `apps/web` and `apps/commerce`. Add package manifests, a lockfile, TypeScript settings, a Node.js version file, ignore rules, and an environment template for local ports and database settings.
- Connect a Vite React app to Fastify with GraphQL Yoga. Allow local browser requests and expose a health endpoint.
- Add development, test, type check, and build scripts. Document prerequisites and startup in `README.md`.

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

**Verify.** Send sequential and concurrent retries through GraphQL against PostgreSQL. Confirm one order ID and one stock deduction. Replay changed input and retry after closure. Reject new purchases after closure. Verify that another run can use the same key independently.

### 1.7 Query recent orders and order details

- Add simulation-scoped GraphQL queries for recent orders, newest first, and a single order with its line items. Fetch only summary fields for the list.

**Verify.** Create orders through the mutation in integration tests. Check ordering, customer, timestamps, quantities, saved unit prices, and totals. Confirm that another run cannot list or retrieve those orders, even with a known order ID.

### 1.8 Show live orders

- Poll inventory and order summaries together. Show time, customer, and total. Preserve the scroll position when reading history.

**Verify.** Submit purchases from a test through GraphQL. Check that the list updates newest first and inventory falls. Check that incoming orders preserve the reading position while browsing history.

### 1.9 Generate purchase candidates and delays

- Choose a random customer and 1–3 distinct in-stock products, capped by the number available. For each product, choose 1–5 units without exceeding observed stock. Return no candidate when all products are sold out.
- Generate a random delay of 200–500 ms between attempts. Keep both functions independent of requests, timers, elapsed time, and attempt counts.

**Verify.** Control the random source in tests. Check both delay bounds, distinct products, quantity limits, the last available unit, and sold-out inventory.

### 1.10 Run and finish an unattended simulation

- Connect Start to the purchase generator and typed mutation. Attempt the first purchase immediately after loading the customer IDs and inventory. Apply a new random delay before each subsequent attempt. Let Commerce decide whether a purchase succeeds when displayed stock is stale.
- Show the run status in the header. Continue until all products sell out, with no time or attempt limit. Settle outstanding requests, then close intake. Show actionable errors for API failures and never report unfinished work as successful.

**Verify.** Run one demo unattended and compare confirmed orders with inventory changes. Check that the first attempt has no delay. Hold a request open when inventory sells out and verify that no new attempts start and closure waits for it. Test failed closure and timer cleanup on unmount.

### 1.11 Restart without carrying over state

- Wire Restart to a new simulation ID and a fresh random sequence. Reset run-specific views. Cancel old timers and ignore late responses from the previous run.

**Verify.** Restart without resetting infrastructure. Check initial stock and empty history before the first new purchase. Deliver a delayed response from the first run and verify that it cannot change the second run or trigger extra purchases.

### 1.12 Verify two consecutive demos from a clean checkout

- Check the links in the README. Verify installation, database startup, migration, seeding, application startup, and shutdown from the README. Record code generation, test, type check, and build results in the PR.

**Verify.** Follow the README instructions from a clean checkout. Run two consecutive demos without manual data changes or service restarts. For each product in each run, confirm that starting stock minus confirmed quantities equals remaining stock. Check fresh stock and empty history on restart. At the target desktop viewport, verify that only the order list scrolls.

## Step 2 — Microservices and API contracts

**Deliverable.** Run Commerce and Analytics independently and read both from the browser.

**Review workflow.** Merge 2.1–2.7 in order, one PR per subsection. Include tests with each change and apply the completion checks below. Use test fixtures for populated results until PyFlink writes them in Step 4.

### 2.1 Start Analytics independently

- Create `apps/analytics` as a Fastify process with its own configuration, startup command, health check, and test suite.

**Verify.** Start Analytics with Commerce stopped and check its health endpoint. Stop Analytics and confirm Commerce still serves the store.

### 2.2 Isolate database access

- Initialize both databases and roles through Compose when PostgreSQL starts with an empty volume. Configure Drizzle migrations and integration tests for Analytics. Restrict each service to its own database.

**Verify.** Start with a fresh volume. Run each service’s migrations twice and verify that each role can connect only to its own database.

### 2.3 Store cumulative stream results

- Use a single summary row per simulation for the initial API fixtures. Step 4.3 replaces this temporary schema with per-second history and calculates cumulative revenue and order count in SQL.

**Verify.** Use PostgreSQL fixtures to distinguish a missing result from a stored zero. Check that results from another simulation cannot appear.

### 2.4 Serve sales results through REST

- Define the simulation-scoped summary in OpenAPI. Read only the Analytics database. Represent a pending result explicitly and report database errors separately.

**Verify.** Cover handler branches with doubles. Test pending, zero, populated, and isolated runs through the API against PostgreSQL with Commerce offline.

### 2.5 Generate the web client

- Use OpenAPI Generator with `typescript-fetch`. Document a reproducible generation command and include it in the generated-client checks.

**Verify.** Regenerate twice and check for unexpected changes. Exercise the generated client against Analytics for pending and populated results.

### 2.6 Read both services in the browser

- Use TanStack Query with the simulation ID in the query key. Show a waiting state until a result arrives. Keep the last valid result visible with an error indication if a refresh fails.

**Verify.** Test the components that own each behavior. Check recovery and restart, including a late response from the previous simulation. An Analytics outage must not stop purchases.

### 2.7 Verify service independence

- Run two demos with both services. Verify that the browser calls Commerce and Analytics independently.

**Verify.** Confirm orders change inventory while Analytics remains pending without a stream producer. Check that stopping either service leaves the other API reachable.

## Step 3 — Event-driven architecture

**Deliverable.** Publish a durable event for each confirmed purchase through a transactional outbox.

**Review workflow.** Merge 3.1–3.7 in order, one PR per subsection. Include tests with each change and apply the completion checks below. Each PR must be verifiable with only the preceding PRs in place. Step 3 ends at a test consumer. PyFlink deduplication and sales aggregation belong to Step 4.

### 3.1 Define the OrderCreated contract

- Maintain `apps/commerce/src/events/order-created.schema.json` as the shared contract alongside a valid example. Each confirmed order produces exactly one event, so `orderId` identifies the event across retries.
- Require the literal event type, simulation and order UUIDs, a UTC confirmation time ending in `Z`, a total in cents, and at least one line item with a nonempty product ID, quantity, and unit price in cents. Require positive integers for quantities and money. Reject unknown fields on both orders and items.

**Verify.** Validate producer and consumer fixtures against the shared JSON Schema with Ajv and ajv-formats. Reject missing or unknown fields, invalid IDs and timestamps, empty orders, and invalid quantities or amounts.

### 3.2 Store pending events in Commerce

- Add a Drizzle migration for the outbox with an order ID that serves as both primary key and foreign key to the order, a JSON payload, creation time, and nullable publication time. Support reading pending rows and marking a row as published.

**Verify.** Apply migrations to fresh and existing Commerce databases. With PostgreSQL fixtures, reject unknown order IDs and second events for the same order. Mark one row published and confirm only pending rows remain in the next read.

### 3.3 Commit the event with the order

- Insert one pending event in the existing order transaction alongside the order, line items, and stock changes. Build the payload from the saved order's `confirmedAt`, `totalCents`, and confirmed lines. Reuse the original order on replay.

**Verify.** Through GraphQL against PostgreSQL, check that sequential and concurrent retries produce one order, one stock deduction, and one schema-valid event with the original order ID and payload. Check that rejected purchases leave no event. Force the outbox insert to fail and confirm the order, items, and stock changes all roll back.

### 3.4.1 Run the existing demo with Docker Compose

- Containerize Web, Commerce and Analytics alongside PostgreSQL. Replace `db:up` and `db:down` with `make up` and `make down`. Run migrations and seed the catalog automatically. Wait for service readiness. Preserve data across container restarts and remove the project's Compose volumes on `make down`.
- Document the single startup and shutdown workflow in the README.

**Verify.** Start from an empty volume without host Node.js or pnpm. Confirm orders and stock changes in the browser. Verify that `make down` removes the volumes and the next `make up` restores the catalog and customers with no previous simulations, orders or outbox events. Keep PostgreSQL-only integration tests independent of the apps.

### 3.4.2 Provision Kafka and the order topic

- Add a pinned single KRaft broker to Compose with a readiness check. Provision `order-created` with one partition and replication factor one.

**Verify.** Start Compose from a clean volume and inspect the topic metadata from the host. Restart the broker and rerun provisioning to confirm the same topic remains usable.

### 3.5 Publish an event from Node.js

- Use the Confluent JavaScript client in Commerce to publish a supplied event as JSON. Report success only after Kafka acknowledges delivery and propagate failures to the caller.

**Verify.** Use a test double to delay or reject acknowledgement. With real Kafka and the project's Node.js version, send the 3.1 example and have a test consumer validate the received JSON against the schema and compare it with the original payload.

### 3.6 Relay pending events inside Commerce

- Start a single polling relay with Commerce and stop it on shutdown. Prevent overlapping polls. Publish each stored payload through the producer and set the publication time only after acknowledgement. Retry pending rows with the original order ID.

**Verify.** Use test doubles to hold a poll open and check that no second poll starts. Check that failed sends and failed database updates after acknowledgement both cause a retry with the same order ID. Confirm successful rows are skipped and shutdown stops polling.

### 3.7 Verify delivery and recovery end to end

- Exercise the GraphQL purchase path through PostgreSQL, the Commerce relay, and real Kafka. Use a test consumer to compare received events with confirmed orders and their outbox rows.

**Verify.** Stop Kafka, confirm a purchase, and replay it. Check that one row stays pending and reaches the consumer after recovery. Simulate a failure after acknowledgement but before recording publication. Verify that redelivery preserves the order ID and payload, the row eventually becomes published, and each confirmed order has exactly one outbox row even when delivery repeats.

## Step 4 — Stream processing

**Deliverable.** Plot revenue per second, orders per second and cumulative revenue. Refresh the latest ranking of products by units sold in the last 10 seconds every second.

### 4.1 Connect Kafka to Analytics through PyFlink

- Build a Docker image with pinned versions of Python, PyFlink, the JVM, the Kafka and JDBC connectors, and the PostgreSQL driver. Add a JobManager and TaskManager to Compose.

**Verify.** Publish one `OrderCreated` event to Kafka and use a minimal PyFlink job to write it via JDBC to an Analytics test table. Compare the stored values with the event before building the full job.

### 4.2 Validate and deduplicate confirmed orders

- Start the JobManager in Application Mode after Compose provisions `order-created`. Run one continuous PyFlink job directly from `apps/flink/src/job.py`.
- Validate events against the shared JSON Schema. Preserve `confirmedAt` on each valid order for event-time aggregation in 4.3 and 4.4.
- Deduplicate by order ID within each simulation before branching into sales and product aggregates. Retain this state across replay for the supported run lifetime.

**Verify.** Feed the job an invalid event, a valid order, a replay of that order, and a second unique order. Check that only the two unique valid orders reach aggregation with their original payloads and confirmation times.

### 4.3 Store per-second revenue and order counts

- Use `OrderCreated.confirmedAt` as event time for both sales and best sellers. Configure a watermark that trails the maximum observed event timestamp by 1 second. Allow 3 seconds of lateness after each window ends, measured by watermark progress. Emit the first result when the watermark closes the window and accept corrections during the allowance.
- Use one-second tumbling windows aligned to UTC seconds. For each simulation and interval `[start, end)`, sum `totalCents` and count each unique order once, regardless of how many products or units it contains.
- Keep all nonempty seconds in Analytics. Store `simulation_id`, `window_end` (exclusive UTC end), `revenue_cents` and `order_count` in `sales`. Use `(simulation_id, window_end)` as the primary key. Write complete window results via JDBC. A correction replaces that second's values, and repeating the same write leaves them unchanged.
- Calculate cumulative revenue and order count with SQL window functions. Apply `SUM` to each of `revenue_cents` and `order_count` using `OVER (PARTITION BY simulation_id ORDER BY window_end)`. Return the latest totals and window end in the sales summary. Keep the Live orders badge based on the Commerce list. Regenerate the web client.

**Verify.** Deliver orders from different seconds together and replay one. Check that each order lands in its confirmation second, including one exactly on a boundary. Verify that a late order within the allowance updates one row and all subsequent cumulative values. Repeat the write and check that the results stay unchanged. Verify the summary and dashboard with the regenerated client.

### 4.4 Rank best sellers over the last 10 seconds

- Apply the event-time and lateness rules from 4.3. Every second, sum line-item `quantity` by simulation and product over the sliding window `[window_end − 10 seconds, window_end)`.
- Store only the latest ranking per simulation in `product_sales`. Use `simulation_id` as the primary key. Store `window_end` and a JSONB `ranking` mapping product IDs to quantities. Replace the entire mapping on each UPSERT so expired products disappear. An older window's correction must not replace a newer ranking.
- Return products in descending order of quantity. Derive rank from that order.

**Verify.** Include an order with several products and multiple units. Check both interval boundaries, a change in ranking and the removal of an expired product. Confirm that only the latest window remains for each simulation.

### 4.5 Complete results when orders stop

- Use Flink processing-time timers to advance the watermark during gaps between orders. Keep the one-second watermark delay, three-second correction period and confirmation times from 4.3. Exclude clock ticks from revenue and order counts.
- Keep the sales history after sellout. When the last sale leaves the ten-second window, replace the ranking with an empty JSON object. Stop ticking after the correction period and restart on the next order.

**Verify.** Leave Kafka running after a single purchase. Check that its revenue and order count appear without another purchase and remain after the ranking clears. Place another order and check that the ranking resumes with only the new units.

### 4.6 Serve sales history and the latest ranking

- Return all stored seconds in chronological order from `GET /simulations/{simulationId}/sales`. Include per-second revenue and order counts and SQL-derived running totals for both. Regenerate the web client and read the last row for the existing cumulative display.
- Serve the latest ten-second ranking separately at `GET /simulations/{simulationId}/best-sellers`. Sort by descending units sold, then ascending product ID. Both endpoints return arrays directly, including an empty array when no results are available.

**Verify.** Cover handler branches with test doubles. Exercise both views against PostgreSQL with two simulations. Check isolation, time ordering, corrected cumulative values and ranking order. Type-check the regenerated client.

### 4.7 Display three charts and the latest ranking

- Use the generated client, existing polling and Apache ECharts. Plot revenue and order counts as two bar charts and cumulative revenue as a line chart on the same time scale.
- Fill missing seconds with zero revenue and zero orders, carrying cumulative revenue forward. Refresh best sellers every second. Preserve the completed results until restart.

**Verify.** Check empty seconds, an accepted late correction and a product leaving the ranking. Restart and confirm that no previous bars, line points or ranked products remain.

### 4.8 Reconcile stream results with confirmed orders

- Trace Commerce orders through Kafka, PyFlink and Analytics. Include a delayed event from a prior simulation and check that it leaves the selected simulation unchanged.

**Verify.** Reproduce the example in [GOAL.md](GOAL.md). Confirm $80 from two orders in second 5, $45 from one order in second 12 and zero in between. Compare the $125 cumulative result with Commerce. Check the ranking at seconds 13 and 16.

## Step 5 — Integration and final review

**Deliverable.** A repeatable local demo that a new reader can run from the README.

- Exercise the complete path with PostgreSQL, Kafka, and PyFlink. Stop generating purchases, settle in-flight requests, close order intake, and verify outbox delivery, per-second counts, final revenue and the latest ranking before declaring success. Use a bounded wait with a clear error if processing stalls.
- Restart without clearing Kafka, dropping databases, or restarting Flink. Check that old state cannot affect new stock, orders, charts, ranking or completion. Document local cleanup separately.
- Check the dashboard at the documented desktop viewport. Verify internal order scrolling, automatic order updates, readable chart labels, and the absence of page scrolling. Keep the final charts visible.
- Check the architecture diagram and tech stack in the README against the running system. Document setup, startup, usage, and shutdown. Validate the instructions from a clean checkout.

**Verify.** Complete the checklist in GOAL.md, including two consecutive runs and the 1–3 minute target.

## Completion checks for every step

- Run affected unit and integration suites, type checks, builds, and applicable code generators. Verify that regeneration produces no unexpected changes.
- Create unit and integration suites alongside each package’s source tree. Test UI behavior in the component that owns it. Use Vitest and React Testing Library for the web app, the Node.js test runner for services, and pytest for Python. Cover handler branches with doubles and database-backed requests against PostgreSQL.
- Keep fault injection in tests.
