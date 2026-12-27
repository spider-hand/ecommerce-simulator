# ecommerce-simulator

[Project goals](GOAL.md)

A local store simulator for tracking orders, inventory, and sales in real time.

## Architecture

```mermaid
flowchart TD
    Web["React"] -->|GraphQL| Commerce
    Web -->|REST| Analytics
    Commerce --> CDB[("Commerce DB")]
    Analytics --> ADB[("Analytics DB")]
    CDB --> Relay["Outbox relay"]
    Relay -->|OrderCreated| Kafka
    Kafka --> Flink["Apache Flink"]
    Flink --> ADB
```

### Real-time analytics

```mermaid
flowchart TD
    A["New order?"]

    A -->|Yes| B["Receive order from Kafka"]
    A -->|No| C["Scheduled timer fires"]

    B --> D["Set or update timer"]
    D -->|Order data| E["Event stream"]

    C -->|Tick| E
    C -.->|Next tick in 1s| C

    E --> F["Watermark advances"]

    F --> G["Aggregate sales"]
    F --> H["Rank best sellers"]

    style C fill:#fff3cd,stroke:#d6a700,color:#222
    style D fill:#fff3cd,stroke:#d6a700,color:#222
```

## Tech Stack

| Component | Technology |
| --- | --- |
| Frontend | React |
| Backend | Fastify |
| Database | PostgreSQL |
| Stream Processing | Apache Kafka, Apache Flink |

## Getting Started

Requires Make and [Docker](https://docs.docker.com/get-docker/) with Compose v2.23.1 or later.

1. Run `make up` from the repository root.
2. Open [localhost:5173](http://localhost:5173/) and select **Start**. Select **Restart** to run again with fresh stock.
3. Run `make down` to stop the simulator and **delete all demo data**.

To change ports, copy [.env.example](.env.example) to `.env` and edit the port values before startup.
