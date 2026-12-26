import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Dashboard } from './components/Dashboard'
import { startSimulation } from './graphql/simulation'

export function App() {
  const client = useQueryClient()
  const start = useMutation({
    mutationFn: startSimulation,
    networkMode: 'always',
    onSuccess: run => client.setQueryData(['simulation', run.id], run),
  })

  return (
    <main>
      <header>
        <span className="logo" aria-hidden="true">✳</span>
        <h1>Store simulator</h1>
      </header>

      {start.data ? <Dashboard key={start.data.id} initial={start.data} /> : (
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
