import { createApp } from './app.ts'

const app = createApp(Number(process.env.WEB_PORT ?? 5173))
const address = await app.listen({ host: process.env.LISTEN_HOST, port: Number(process.env.COMMERCE_PORT ?? 4000) })

console.log('Commerce listening at ' + address)
