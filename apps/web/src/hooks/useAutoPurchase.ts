import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ClientError } from 'graphql-request'
import type { DashboardSnapshotFragment, PurchaseInput } from '../api-client/commerce/graphql/operations.generated'
import { closeSimulation, getCustomerIds, purchase } from '../api-client/commerce/graphql/simulation'
import { generatePurchase, nextPurchaseDelayMs } from '../utils/purchase'

export type Phase = 'Running' | 'Retrying' | 'Finishing' | 'Completed' | 'Error'

function isTransient(error: unknown) {
  if (error instanceof ClientError) return error.response.status >= 500

  if (error instanceof TypeError) return true

  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'TimeoutError'
}

export function useAutoPurchase(simulationId: string) {
  const client = useQueryClient()
  const [phase, setPhase] = useState<Phase>('Running')
  const [error, setError] = useState('')

  useEffect(() => {
    const queryKey = ['simulation', simulationId]
    const snapshot = () => client.getQueryData<DashboardSnapshotFragment>(queryKey)
    const retries = new Set<ReturnType<typeof setTimeout>>()
    let timer: ReturnType<typeof setTimeout> | undefined
    let customers: string[] = []

    // Count logical orders once, including any time spent waiting for a retry.
    let pending = 0
    let refreshing = false
    let stopped = false
    let closing = false

    function stop() {
      stopped = true
      clearTimeout(timer)
      retries.forEach(clearTimeout)
    }

    function fail(message: string) {
      if (stopped) return

      stop()
      setPhase('Error')
      setError(message)
    }

    async function finish() {
      closing = true

      try {
        const closed = await closeSimulation(simulationId)

        if (stopped) return

        await client.cancelQueries({ queryKey })

        if (stopped) return

        client.setQueryData(queryKey, closed)
        setPhase('Completed')
        stop()
      } catch {
        fail('Could not close orders. Check Commerce, then reload and press Start to retry.')
      }
    }

    // Recheck the cache before each send and after every response.
    function schedule(immediate = false) {
      if (stopped || closing) return

      const run = snapshot()

      if (!run) return

      if (run.inventory.every(item => item.quantity === 0)) {
        clearTimeout(timer)
        setPhase('Finishing')

        if (!pending) void finish()

        return
      }

      if (retries.size || refreshing) return

      setPhase('Running')

      if (timer !== undefined) return

      if (immediate) send()
      else timer = setTimeout(send, nextPurchaseDelayMs())
    }

    function send() {
      timer = undefined

      const run = snapshot()

      if (stopped || closing || !run) return

      const candidate = generatePurchase(customers, run.inventory)

      if (!candidate) return schedule()

      pending++
      void submit({ ...candidate, simulationId, requestKey: crypto.randomUUID() }, 0)
      schedule()
    }

    async function submit(input: PurchaseInput, attempt: number) {
      try {
        await purchase(input)
      } catch (cause) {
        if (stopped) return

        clearTimeout(timer)
        timer = undefined

        if (cause instanceof ClientError && cause.response.errors?.[0]?.extensions?.code === 'INSUFFICIENT_STOCK') {
          if (!refreshing) {
            refreshing = true

            try {
              await client.invalidateQueries({ queryKey }, { throwOnError: true })
            } catch {
              return fail('Could not refresh stock. Check Commerce, then reload and press Start.')
            }

            refreshing = false
          }
        } else if (isTransient(cause) && attempt < 3) {
          setPhase('Retrying')

          const retry = setTimeout(() => {
            void submit(input, attempt + 1).finally(() => {
              retries.delete(retry)
              schedule()
            })
          }, 500 * 2 ** attempt)

          retries.add(retry)
          schedule()

          return
        } else {
          return fail('Purchase failed. Check Commerce and PostgreSQL, then reload and press Start.')
        }
      }

      pending--
      schedule()
    }

    getCustomerIds().then(ids => {
      if (!ids.length) return fail('No customers found. Check the seed data and reload.')

      customers = ids
      schedule(true)
    }, () => fail('Could not load customers. Check Commerce and reload.'))

    return stop
  }, [client, simulationId])

  return { phase, error }
}
