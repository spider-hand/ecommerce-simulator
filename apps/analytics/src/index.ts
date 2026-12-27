import { createApp } from './app.ts'

const app = createApp()
const address = await app.listen({ port: Number(process.env.ANALYTICS_PORT ?? 4001) })

console.log('Analytics listening at ' + address)
