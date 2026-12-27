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

## Tech Stack

| Component | Technology |
| --- | --- |
| Frontend | React |
| Backend | Fastify |
| Database | PostgreSQL |
| Stream Processing | Apache Kafka, Apache Flink |

## Getting Started

Requires [Node.js](https://nodejs.org/en/download) 24.24.0, [pnpm](https://pnpm.io/installation) 10.32.1, and [Docker](https://docs.docker.com/get-docker/) with Compose v2.23.1 or later.

Run from the repository root on first use. `pnpm db:up` starts PostgreSQL and provisions separate databases and roles for Commerce and Analytics, including on existing volumes. `pnpm db:migrate` applies both services' migrations.

```sh
pnpm install --frozen-lockfile
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [localhost:5173](http://localhost:5173/) and select **Start**. Select **Restart** to run again with fresh stock.

- **Stop** — Press `Ctrl+C`, then run `pnpm db:down`.
- **Start again** — Run `pnpm db:up`, then `pnpm dev`.

To change ports, copy [.env.example](.env.example) to `.env` and edit the port values before startup.
