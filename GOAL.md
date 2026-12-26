# ecommerce-simulator | Project goals

Build a local, single-screen simulation of a small online store from an empty repository. A developer should be able to start a two-minute demo, watch customers place orders, and explain why three sales figures change at different times.

| Question | Measurement |
| --- | --- |
| How much had the store sold when the last report ran? | A database query recomputes cumulative sales about every 30 seconds. |
| How much has the event processor counted so far? | A stream processor updates cumulative sales for each unique confirmed order. |
| How busy is the store right now? | A sliding window measures revenue and orders in the last 10 seconds, advancing every second. |

The audience includes the developer building the app and readers running it locally for the first time. The browser simulates customers. Real services validate purchases, update stock, publish events, and calculate sales. [PLAN.md](PLAN.md) describes how to build and verify the system in six steps.

## What the viewer sees

Design a compact dashboard from scratch. Choose five products and provide a small local image or icon for each. Fit the dashboard in one desktop viewport. Only the order list needs internal scrolling.

| Area | What it shows |
| --- | --- |
| Simulation control | Start or Restart, run status, elapsed time, and progress |
| Inventory | Five products with images, prices, available quantities, and stock bars |
| Live orders | Newest orders first, with time, customer, and total. Keep the current row in view as orders arrive when browsing history. |
| Order details | Show the latest order ID, timestamp, customer, products, quantities, unit prices, and total. Select a row to pin it. Back to latest resumes automatic updates. |
| Sales analytics | Cumulative revenue, order count, and last update for both methods. Overlay the stream line and the stepped batch line on one chart. |
| Real-time sales | Revenue and order count over the last 10 seconds, plus a rolling revenue chart updated every second |

Place controls across the top, inventory, orders, and details side by side, and the two sales views below them. Keep the final charts visible after completion.

## One run

1. **Start.** Create a unique simulation ID. Load a fixed catalog, customer pool, and starting quantities. Begin with no orders or sales.
2. **Observe.** The browser attempts the first purchase immediately, then waits a random interval between attempts. It randomly selects a customer, in-stock products, and quantities for each purchase. Each confirmed order reduces stock and appears in the order list.
3. **Compare.** The stream total changes as events arrive. The batch total changes roughly every 30 seconds. The rolling figure can fall while cumulative revenue continues to rise.
4. **Finish.** When all products sell out, stop generating orders, let outstanding work settle, and perform a final batch. Once the last sale leaves the window, rolling revenue and count reach zero. The two cumulative results should agree with confirmed orders.
5. **Restart.** Repeat from the same initial inventory with a new ID and a new random sequence. No manual cleanup or infrastructure restart is required.

Aim for 1–3 minutes per run, including final processing. Order counts and timing vary. Selling the same inventory at fixed prices yields the same final revenue. Correctness is measured against the orders confirmed in that run.

### How to read the charts

Suppose the only purchases are $80 at second 5 and $45 at second 12. Once both events have arrived, cumulative stream revenue is $125. At second 16, the last 10 seconds contain only the $45 purchase. At second 30, the first completed batch covering both orders shows $125, while the rolling figure has returned to $0. The charts answer different questions about the same two sales.

## Learning outcomes

Readers should be able to explain the problem each technique solves, locate its implementation and tests, and describe one trade-off and a representative failure mode.

| Topic | Question the project answers |
| --- | --- |
| GraphQL | How do typed operations, resolvers, batching, errors, and client caching shape reads and writes? |
| Microservices | Why do Commerce and Analytics own separate data, and when do they communicate synchronously? |
| Event-driven architecture | How does a committed order reach Kafka via the transactional outbox, and why can delivery repeat? |
| Batch processing | How does a periodic SQL query recompute totals, and how long can those totals lag? |
| Stream processing | How does PyFlink maintain cumulative state, handle duplicates, and expire sales from an event-time window? |

Use the dashboard to compare outcomes. Use English and Japanese guides, code links, tests, and diagrams to explain the architecture. Cover Kafka in the event-driven guide and Flink in the stream guide. Explain representative failures and recovery in the guides without adding fault controls to the demo.

## Scope limits

- One store, one desktop dashboard, one active demo, and one business event type, `OrderCreated`.
- Omit buyer-facing checkout, manual orders, authentication, payments, delivery, returns, replenishment, and customer behavior models.
- Omit pause, speed controls, manual job execution, replay, fault injection, service maps, and infrastructure monitoring panels.
- Keep the browser connected directly to both APIs. Exclude a BFF, a separate simulator service, and standalone React lessons.
- Leave production clustering, cloud deployment, load testing, and advanced distributed transaction patterns outside the project.

## Definition of done

- [ ] A new reader can follow the English or Japanese README to start the local system and complete a demo without editing data.
- [ ] Start runs the full simulation unattended. The dashboard fits the target desktop viewport and order details follow, pin, and resume.
- [ ] Confirmed quantities explain all stock changes. Inventory stays nonnegative, and retries do not create extra orders.
- [ ] The batch and stream charts visibly update at different rates. The rolling chart reflects the last 10 seconds even when demand stops.
- [ ] Final cumulative counts and revenue from both paths match Commerce for the same simulation. Failures or unfinished work cannot appear as a successful run.
- [ ] A second run begins with clean charts and initial stock. Delayed events from earlier runs cannot affect it.
- [ ] Tests exercise the real data paths and the edge cases in [PLAN.md](PLAN.md). Type checks, builds, and generated-client checks pass.
- [ ] Both language editions cover all five topics, the system architecture, and data consistency.
