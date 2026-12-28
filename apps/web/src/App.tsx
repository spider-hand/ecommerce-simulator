import { Dashboard } from './components/Dashboard'
import { Header } from './components/Header'
import { useSimulation } from './hooks/useSimulation'

export function App() {
  const {
    simulation,
    isGetSimulationError,
    updateSimulation,
    isUpdatingSimulation,
    isUpdateSimulationError,
  } = useSimulation()

  return (
    <main>
      {!simulation && <Header />}

      {isGetSimulationError && <p role="alert">Check Commerce and PostgreSQL. Retrying automatically.</p>}

      {simulation === undefined ? (
        <p role="status">Checking store…</p>
      ) : simulation ? (
        <Dashboard
          key={simulation.id}
          simulation={simulation}
          onRestart={() => updateSimulation(simulation.id)}
          restarting={isUpdatingSimulation}
          restartFailed={isUpdateSimulationError}
        />
      ) : (
        <section className="intro">
          <div>
            <h2>Store inventory</h2>
            <p>Start a simulation to track stock and orders.</p>
            <button disabled={isUpdatingSimulation} onClick={() => updateSimulation(null)}>
              {isUpdatingSimulation ? 'Starting…' : 'Start'}
            </button>
            {isUpdateSimulationError && (
              <p role="alert">Could not start. Check Commerce and PostgreSQL, then try again.</p>
            )}
          </div>
          <img src="/headphones.webp" alt="" />
        </section>
      )}
    </main>
  )
}
