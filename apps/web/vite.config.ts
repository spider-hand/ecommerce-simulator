import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', ['WEB_PORT', 'COMMERCE_PORT'])

  return {
    server: { port: Number(env.WEB_PORT ?? 5173), strictPort: true },
    define: {
      'import.meta.env.COMMERCE_PORT': JSON.stringify(env.COMMERCE_PORT ?? '4000'),
    },
  }
})
