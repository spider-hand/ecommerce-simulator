import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../src/App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows progress, then success after one GraphQL request', async () => {
  // Hold the response until the pending state is visible.
  const request = Promise.withResolvers<Response>()
  const fetch = vi.fn(() => request.promise)
  vi.stubGlobal('fetch', fetch)

  // Open the page and complete the request.
  const page = render(createElement(App))
  expect(screen.getByRole('status').textContent).toContain('Connecting…')
  request.resolve(Response.json({ data: { health: 'ok' } }))

  // Expect success and no new request on rerender.
  await screen.findByText('Connected')
  page.rerender(createElement(App))
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/\/graphql$/),
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ query: 'query CheckCommerce { health }' }),
    }),
  )
})

it.each([
  ['network error', async () => { throw new TypeError('offline') }],
  ['HTTP error', async () => new Response(null, { status: 503 })],
  ['GraphQL error', async () => Response.json({ errors: [{ message: 'failed' }] })],
  ['unexpected data', async () => Response.json({ data: {} })],
  ['invalid JSON', async () => new Response('invalid')],
] as const)('shows recovery instructions on %s', async (_, respond) => {
  // Simulate a failed connection.
  const fetch = vi.fn(respond)
  vi.stubGlobal('fetch', fetch)

  // Open the page.
  render(createElement(App))

  // Expect instructions to reload without an automatic retry.
  await screen.findByText('Connection failed')
  expect(screen.getByRole('status').textContent).toContain('reload the page')
  expect(fetch).toHaveBeenCalledTimes(1)
})
