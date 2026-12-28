import { afterAll } from 'vitest'
import { webStore } from '../../../../commerce/tests/integration/webStore.ts'

const store = webStore(Number(process.env.COMMERCE_TEST_PORT))

afterAll(store.dispose)

export const { purchase, getSimulation, closeSimulation } = store
