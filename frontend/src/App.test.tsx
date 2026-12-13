// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { dailyTotals } from './api'
import App from './App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('daily chart fills gaps through the current UTC day', () => {
  const result = dailyTotals(
    { month: '2026-09', daily: [{ date: '2026-09-02', admitted: 5 }] },
    new Date('2026-09-04T02:00:00+05:30'),
  )
  expect(result.map((item) => item.count)).toEqual([0, 5, 0])
})

test('register, display usage, issue one-time secret, revoke and log out', async () => {
  const user = userEvent.setup()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  const key = { id: 'test-key', name: 'App key', prefix: 'mf_prefix', createdAt: '2026-09-02T00:00:00Z' }
  let keys: (typeof key & { revokedAt?: string })[] = []
  const fetchMock = vi.fn(async (url: string, options: RequestInit) => {
    switch (url) {
      case '/api/v1/auth/register':
        return Response.json({ accessToken: 'session', organizationName: 'Acme', expiresIn: 900 })
      case '/api/v1/keys':
        if (options.method === 'POST') {
          keys = [key]
          return Response.json({ ...key, secret: 'mf_prefix_private' })
        }
        return Response.json({ items: keys })
      case '/api/v1/keys/test-key':
        keys = [{ ...key, revokedAt: '2026-09-03T00:00:00Z' }]
        return new Response(null, { status: 204 })
      case '/api/v1/requests':
        return Response.json({ items: [] })
      case '/api/v1/usage':
        return Response.json({
          month: '2026-09',
          plan: 'PRO',
          monthlyPricePaise: 49900,
          requestsPerMinute: 100,
          activeKeyLimit: 5,
          monthlyLimit: 50000,
          admitted: 0,
          remaining: 50000,
          daily: [],
        })
      default:
        throw new Error('Unexpected fetch')
    }
  })
  vi.stubGlobal('fetch', fetchMock)
  render(<App />)
  const click = async (name: string) => user.click(await screen.findByRole('button', { name }))
  await click('Create workspace')
  await user.type(screen.getByLabelText('Organization name'), 'Acme')
  await user.type(screen.getByLabelText('Email address'), 'user@example.org')
  await user.type(screen.getByLabelText('Password'), 'test-password')
  await user.selectOptions(screen.getByRole('combobox'), 'PRO')
  await click('Create workspace')
  await screen.findByText('₹499')
  expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).plan).toBe('PRO')
  expect(fetchMock.mock.calls[1][1].headers).toEqual({ Authorization: 'Bearer session' })
  await click('Create key')
  await user.type(screen.getByLabelText('Key name'), 'App key')
  await click('Generate key')
  await screen.findByText('mf_prefix_private')
  await click('Done')
  expect(screen.queryByText('mf_prefix_private')).toBeNull()
  await click('Revoke')
  await click('Revoke key')
  await screen.findByText('Revoked')
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/keys/test-key',
    expect.objectContaining({ method: 'DELETE' }),
  )
  await click('Sign out')
  expect(screen.queryByText('Acme')).toBeNull()
  expect(localStorage.length + sessionStorage.length).toBe(0)
})
