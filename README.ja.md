# ecommerce-simulator

[English](README.md) · [ガイド目次](docs/README.md) · [実装計画](PLAN.md)

Step 1.1ではReactからFastifyを経由してGraphQL Yogaに接続できることを確認します。DBとDockerは不要です。

## ローカルで起動する

Node.js 24.24.0とpnpm 10.32.1を使います。nvmを利用する場合は、リポジトリのルートで `nvm install` を実行すると [.nvmrc](.nvmrc) のバージョンに切り替わります。pnpmが未導入の場合は `npm install -g pnpm@10.32.1` でインストールします。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

両サーバーが起動したら[接続確認画面](http://localhost:5173/)を開き、**Connected**と表示されることを確認します。Ctrl+Cで両方を停止できます。

初期設定のまま使う場合、環境変数ファイルは不要です。ポートを変える場合はルートにある [.env.example](.env.example) を `.env` にコピーし、`WEB_PORT` または `COMMERCE_PORT` を編集して両アプリを再起動します。CommerceのCORS設定に合わせてlocalhostで開いてください。

## 接続を確認する

[React](apps/web/src/App.tsx) はページ読み込み時に一度だけ `/graphql` にPOSTします。`{ health }` の結果が `"ok"` で、GraphQLエラーがなければ成功です。[Fastifyのヘルスチェック](apps/commerce/src/app.ts)ではサーバー単体の応答を確認できます。

```sh
curl http://localhost:4000/health
```

正常時は `{"status":"ok"}` が返ります。画面に**Connection failed**と表示されたら、サーバーの起動とポートを確認して再読み込みしてください。タイムアウトは5秒です。通信を追いやすくするため、定期的な問い合わせは行いません。復旧も自動では検知しません。

復旧を試すには、まず `pnpm --filter web dev` だけを実行して画面を開きます。別のターミナルで `pnpm --filter commerce dev` を実行し、再読み込みするまで失敗表示が続くことを確認します。

## 動作を検証する

```sh
pnpm test
pnpm typecheck
pnpm build
```

[Webのテスト](apps/web/tests/unit/App.test.ts)では通信をモックします。[Commerceのテスト](apps/commerce/tests/unit/app.test.ts)ではヘルスチェック、GraphQL、ブラウザのプリフライトをメモリ上で検証します。

## ストアを初期化する

Step 1.2ではDockerとCompose v2を使います。依存関係をインストールした後、リポジトリのルートで次のコマンドを実行します。5432番ポートが使用中なら、先にルートの `.env` に `POSTGRES_PORT=55432` を設定します。

```sh
pnpm db:up
pnpm db:migrate
pnpm db:seed
```

[seed](apps/commerce/src/db/seed.ts) で商品5点を各200個、顧客200人を登録します。再実行すると同じIDの行は[初期値](apps/commerce/src/db/catalog.ts)に戻り、他の行は残ります。

- `pnpm test:integration` で、専用のPostgreSQLコンテナを使って[マイグレーションとseedを検証](apps/commerce/tests/integration/db/seed.test.ts)します。
- [スキーマ](apps/commerce/src/db/schema.ts)を変更した場合だけ `pnpm db:generate` を実行し、生成されたSQLを確認してから `pnpm db:migrate` で適用します。
- `pnpm db:down` でデータを残して停止します。**このプロジェクトのローカルボリュームをすべて削除する場合のみ** `docker compose down --volumes` を使います。
