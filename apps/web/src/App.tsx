import { useEffect, useState } from 'react'

const endpoint = 'http://localhost:' + import.meta.env.COMMERCE_PORT + '/graphql'

const messages = {
  pending: ['Connecting…', 'Waiting for Commerce to respond.'],
  success: ['Connected', 'Commerce responded successfully.'],
  error: ['Connection failed', 'Make sure Commerce is running, then reload the page.'],
}

async function checkConnection(signal: AbortSignal) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'query CheckCommerce { health }' }),
    signal,
  })

  if (!response.ok) return false

  const result = await response.json()

  return !result.errors?.length && result.data?.health === 'ok'
}

export function App() {
  const [status, setStatus] = useState<keyof typeof messages>('pending')
  const [title, description] = messages[status]

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])

    checkConnection(signal)
      .then(ok => setStatus(ok ? 'success' : 'error'))
      .catch(() => setStatus('error'))

    return () => controller.abort()
  }, [])

  return (
    <main>
      <h1>Commerce <span>connection check</span></h1>

      <section role="status" className={status}>
        <strong>{title}</strong>
        <p>{description}</p>
      </section>

      <footer>GraphQL <code>{endpoint}</code></footer>
    </main>
  )
}
