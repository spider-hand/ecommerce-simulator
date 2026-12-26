# ecommerce-simulator

[日本語](README.ja.md) · [Guide index](docs/README.md) · [Implementation plan](PLAN.md)

Step 1.1 checks the path from React through Fastify to GraphQL Yoga. No database or Docker is required.

## Start locally

Use Node.js 24.24.0 and pnpm 10.32.1. With nvm, run `nvm install` from the repository root to select the version in [.nvmrc](.nvmrc). If needed, install pnpm with `npm install -g pnpm@10.32.1`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the connection check](http://localhost:5173/) once both servers are ready. Look for **Connected**. Stop both servers with Ctrl+C.

The defaults work without an environment file. To change ports, copy [.env.example](.env.example) to `.env` in the root, edit `WEB_PORT` or `COMMERCE_PORT`, then restart both apps. Use localhost so the browser origin matches the Commerce CORS setting.

## Check the connection

[React](apps/web/src/App.tsx) sends one POST to `/graphql` per page load. The query `{ health }` must return `"ok"` without GraphQL errors. A separate [Fastify endpoint](apps/commerce/src/app.ts) checks the server independently.

```sh
curl http://localhost:4000/health
```

Expect `{"status":"ok"}`. If the page shows **Connection failed**, check the server and ports, then reload. The request times out after five seconds. A one-time check keeps requests easy to trace, but unlike polling it cannot detect recovery automatically.

To test recovery, start only `pnpm --filter web dev` and open the page. Run `pnpm --filter commerce dev` in a second terminal. The failure should remain until you reload.

## Verify

```sh
pnpm test
pnpm typecheck
pnpm build
```

[Web tests](apps/web/tests/unit/App.test.ts) simulate responses. [Commerce tests](apps/commerce/tests/unit/app.test.ts) exercise HTTP health, GraphQL and browser preflight in memory.

## Initialize the store

Step 1.2 requires Docker with Compose v2. Run these commands from the repository root after installing dependencies. If port 5432 is busy, set `POSTGRES_PORT=55432` in the root `.env` first.

```sh
pnpm db:up
pnpm db:migrate
pnpm db:seed
```

The [seed](apps/commerce/src/db/seed.ts) creates five products with 200 units each and 200 customers. Running it again restores [the defaults](apps/commerce/src/db/catalog.ts) for matching IDs and keeps unrelated rows.

- Run `pnpm test:integration` to [verify migrations and seeding](apps/commerce/tests/integration/db/seed.test.ts) in a separate PostgreSQL container.
- Run `pnpm db:generate` only after changing the [schema](apps/commerce/src/db/schema.ts). Review the generated SQL before applying it with `pnpm db:migrate`.
- Stop PostgreSQL with `pnpm db:down` to keep the data. Use `docker compose down --volumes` **only to delete all local project volumes**.
