import { createApp } from './app.ts'

const app = createApp(Number(process.env.WEB_PORT ?? 5173))
const address = await app.listen({ host: process.env.LISTEN_HOST, port: Number(process.env.ANALYTICS_PORT ?? 4001) })

console.log('Analytics listening at ' + address)
