# ecommerce-simulator

[日本語](README.ja.md) · [Learning guides](docs/README.md) · [Project goals](GOAL.md)

A local online store simulator for exploring inventory and sales processing.

## Set up locally

Use Node.js 24.24.0, pnpm 10.32.1, and Docker with Compose v2.23.1 or later. If you use nvm, run `nvm install` from the repository root to select the version in [.nvmrc](.nvmrc).

The default ports are 5173 for the browser, 4000 for Commerce, and 5432 for PostgreSQL. To change them, copy [.env.example](.env.example) to `.env` in the repository root and edit the relevant ports before starting.

Run these commands from the repository root on first use.

```sh
pnpm install --frozen-lockfile
pnpm db:up
pnpm db:migrate
pnpm db:seed
```

## Start and stop

If PostgreSQL is stopped, run `pnpm db:up`. Run `pnpm dev` and open [localhost:5173](http://localhost:5173/) or the port you configured.

Press Ctrl+C to stop the apps. Run `pnpm db:down` to stop PostgreSQL and keep its data.
