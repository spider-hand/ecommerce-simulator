# ecommerce-simulator

A store simulator for tracking orders, inventory, and sales in real time.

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

### Real-time Analytics

```mermaid
sequenceDiagram
    participant Kafka
    participant Flink
    participant Analytics
    participant Dashboard

    Kafka->>Flink: Order at 12:00:00
    Dashboard->>Analytics: Poll
    Analytics-->>Dashboard: Previous results

    Kafka->>Flink: Order at 12:00:02.100
    Note over Flink: Watermark passes 12:00:01
    Flink->>Analytics: Save sales totals

    Dashboard->>Analytics: Poll
    Analytics-->>Dashboard: Updated results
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
