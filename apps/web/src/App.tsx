import { useState } from 'react'
import type { DashboardSnapshotFragment } from './api-client/commerce/graphql/operations.generated'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Dashboard } from './components/Dashboard'
import { Header } from './components/Header'
import { startSimulation } from './api-client/commerce/graphql/simulation'

export function App() {
  const client = useQueryClient()
  const [current, setCurrent] = useState<DashboardSnapshotFragment>()

  const start = useMutation({
    mutationFn: startSimulation,
    networkMode: 'always',
    onSuccess: run => {
      client.setQueryData(['simulation', run.id], run)
      setCurrent(run)
    },
  })

  return (
    <main>
      {!current && <Header />}

      {current ? (
        <Dashboard
          key={current.id}
          initial={current}
          onRestart={() => start.mutate()}
          restarting={start.isPending}
          restartFailed={start.isError}
        />
      ) : (
        <section className="intro">
          <div>
            <h2>Store inventory</h2>
            <p>Start a simulation to track stock and orders.</p>
            <button disabled={start.isPending} onClick={() => start.mutate()}>
              {start.isPending ? 'Starting…' : 'Start'}
            </button>
            {start.isError && (
              <p role="alert">Could not start. Check Commerce and PostgreSQL, then try again.</p>
            )}
          </div>
          <img src="/headphones.webp" alt="" />
        </section>
      )}
    </main>
  )
}
