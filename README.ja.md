# ecommerce-simulator

[English](README.md) · [学習ガイド](docs/README.md) · [プロジェクトの目標](GOAL.md)

オンラインストアの在庫管理や売上集計の仕組みを学ぶための、ローカルで動くシミュレーターです。

## 初期設定

Node.js 24.24.0、pnpm 10.32.1、Docker と Compose v2.23.1 以降を使います。nvm を使う場合は、リポジトリのルートで `nvm install` を実行すると [.nvmrc](.nvmrc) のバージョンを使用できます。

初期設定ではブラウザ用に 5173、Commerce に 4000、PostgreSQL に 5432 を使います。変更する場合は、起動前にリポジトリのルートで [.env.example](.env.example) を `.env` にコピーし、該当するポートを編集してください。

初回はリポジトリのルートで次のコマンドを実行します。

```sh
pnpm install --frozen-lockfile
pnpm db:up
pnpm db:migrate
pnpm db:seed
```

## 起動と停止

PostgreSQL が停止している場合は `pnpm db:up` で起動します。`pnpm dev` を実行し、[localhost:5173](http://localhost:5173/) を開きます。ポートを変更した場合は設定した番号を使ってください。

Ctrl+C でアプリを停止します。`pnpm db:down` でデータを残したまま PostgreSQL を停止できます。
