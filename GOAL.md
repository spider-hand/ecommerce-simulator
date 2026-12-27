# ecommerce-simulator | Project goals

Build a local, single-screen simulation of a small online store from an empty repository. A developer should be able to run a short demo, compare revenue with order volume over time, and identify the products selling fastest.

| Question | Measurement |
| --- | --- |
| When did sales rise or fall? | Revenue from orders confirmed in each second. |
| When did customers place the most orders? | Number of distinct orders confirmed in each second. |
| How much has the store earned so far? | Running sum of per-second revenue since the start of the simulation. |
| Which products are selling fastest? | Units sold per product in the last 10 seconds, ranked from highest to lowest and refreshed every second. |

The audience includes the developer building the app and readers running it locally for the first time. The browser simulates customers. Real services validate purchases, update stock, publish events, and calculate sales. [PLAN.md](PLAN.md) describes how to build and verify the system in five steps.

## What the viewer sees

Design a compact dashboard from scratch. Choose five products and provide a small local image or icon for each. Fit the dashboard in one desktop viewport. Only the order list needs internal scrolling.

| Area | What it shows |
| --- | --- |
| Simulation control | Start or Restart and run status |
| Inventory | Five products with images, prices, available quantities, and stock bars |
| Live orders | Newest orders first, with time, customer, and total. Keep the current row in view as orders arrive when browsing history. |
| Revenue per second | Bar chart of sales in each one-second interval |
| Orders per second | Bar chart of order counts over the same intervals |
| Cumulative revenue | Line chart of revenue since the run began |
| Best sellers | Latest ranking by units sold in the last 10 seconds |

Keep the controls at the top and inventory and live orders side by side. Align the three charts on the same time axis. Show the cumulative order count alongside cumulative revenue and the number of live orders in the list header. Keep the results visible after completion.

## One run

1. **Start.** Create a unique simulation ID. Load a fixed catalog, customer pool, and starting quantities. Begin with no orders or sales.
2. **Observe.** The browser attempts the first purchase immediately, then waits a random interval between attempts. It randomly selects a customer, in-stock products, and quantities for each purchase. Each confirmed order reduces stock and appears in the order list.
3. **Compare.** Refresh the charts and ranking automatically. Use the time Commerce confirmed each order (`confirmedAt`) so orders delivered together by Kafka still appear in their original seconds. Show zero revenue and zero orders for empty seconds and carry the cumulative revenue forward.
4. **Finish.** When all products sell out, stop generating purchases and wait for the final sales results. Compare the sum of per-second revenue with the confirmed order totals in Commerce. Keep the completed run available for review.
5. **Restart.** Begin with fresh inventory, a new simulation ID, empty charts and no ranked products. Previous results must stay isolated. Running `make down` removes the simulator's data.

Aim for 1–3 minutes per run, including final processing. Order counts and timing vary. Selling the same inventory at fixed prices yields the same final revenue. Correctness is measured against the orders confirmed in that run.

### How to read the results

Suppose two orders for $30 and $50 are confirmed during second 5 and another for $45 during second 12. The first two orders include three units of one product between them. The last order contains one unit of another product.

| Time since start | Revenue per second | Orders per second | Cumulative revenue |
| --- | ---: | ---: | ---: |
| Second 5 | $80 | 2 | $80 |
| Each second from 6 through 11 | $0 | 0 | $80 |
| Second 12 | $45 | 1 | $125 |

At second 13, both products appear in the ranking, with three units ahead of one. At second 16, only the product sold during second 12 remains in the last 10 seconds. Cumulative revenue stays at $125.

## Learning outcomes

Readers should be able to explain the problem each technique solves, locate its implementation and tests, and describe one trade-off and a representative failure mode.

| Topic | Question the project answers |
| --- | --- |
| GraphQL | How do typed operations, resolvers, batching, errors, and client caching shape reads and writes? |
| Microservices | Why do Commerce and Analytics own separate data, and why can their views of sales differ temporarily? |
| Event-driven architecture | How does a committed order reach Kafka via the transactional outbox, and why can delivery repeat? |
| Stream processing | How does PyFlink deduplicate orders, group them by confirmation time and correct window results when orders arrive late? |

Use the dashboard to compare one-second sales intervals with the overlapping 10-second windows used for best sellers. Explore failure and recovery through tests.

## Scope limits

- One store, one desktop dashboard, one active demo, and one business event type, `OrderCreated`.
- Omit buyer-facing checkout, manual orders, authentication, payments, delivery, returns, replenishment, and customer behavior models.
- Omit pause, speed controls, manual job execution, replay, fault injection, service maps, and infrastructure monitoring panels.
- Keep the browser connected directly to both APIs. Exclude a BFF, a separate simulator service, and standalone React lessons.
- Leave production clustering, cloud deployment, load testing, and advanced distributed transaction patterns outside the project.

## Definition of done

- [ ] A new reader can follow the README to start the local system and complete a demo without editing data.
- [ ] Start runs the full simulation unattended. The dashboard fits the target desktop viewport and the order list preserves the reading position as new orders arrive.
- [ ] Confirmed quantities explain all stock changes. Inventory stays nonnegative, and retries do not create extra orders.
- [ ] Each unique order contributes its total and one order to its confirmation second. Empty seconds show zero for both bars and a flat cumulative line.
- [ ] Orders accepted within the late arrival allowance correct the affected seconds and subsequent cumulative revenue without double counting.
- [ ] The ranking refreshes every second, shows only products sold in the latest 10-second window and orders them by units sold. Products disappear when their last sale leaves the window.
- [ ] Final revenue matches Commerce for the same simulation. Failures or unfinished work cannot appear as a successful run.
- [ ] A second run begins with clean charts, an empty ranking and initial stock. Delayed events from earlier runs cannot affect it.
- [ ] Tests exercise the real data paths and the edge cases in [PLAN.md](PLAN.md). Type checks, builds, and generated-client checks pass.
- [ ] The README describes the architecture, tech stack, and how to run and stop the simulator.
