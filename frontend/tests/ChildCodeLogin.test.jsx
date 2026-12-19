import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LoginForm from '../src/LoginForm'
import ChildLoginCode from '../src/ChildLoginCode'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('HTML from an outdated API shows a service error instead of a JSON parser error', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: false, status: 404,
    json: async () => { throw new SyntaxError('Unexpected token <') },
  }))
  render(<ChildLoginCode childId={3} token="parent-token" />)
  await userEvent.click(screen.getByRole('button', { name: 'Generate child login code' }))
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Child login service is unavailable. Please try again later.'
  )
  expect(screen.queryByLabelText('Child login code')).toBeNull()
})

test('child login sends only the normalized code and starts a child session', async () => {
  const session = { token: 'child-token', user: { id: 12, childId: 3, role: 'child' } }
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => session })
  vi.stubGlobal('fetch', fetchMock)
  const onLogin = vi.fn()
  render(<LoginForm onLogin={onLogin} onRegister={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Child log in' }))
  expect(screen.queryByLabelText('Email')).toBeNull()
  await userEvent.type(screen.getByLabelText('Login code'), 'abcdefgh')
  await userEvent.click(screen.getByRole('button', { name: 'Log in with code' }))
  expect(fetchMock).toHaveBeenCalledWith('/api/auth/child-login', expect.objectContaining({
    body: JSON.stringify({ code: 'ABCDEFGH' }),
  }))
  expect(onLogin).toHaveBeenCalledWith(session)
})

test('invalid and rate-limited codes do not start a session; returning restores normal login', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ retryAfter: 120 }) })
  vi.stubGlobal('fetch', fetchMock)
  const onLogin = vi.fn()
  render(<LoginForm onLogin={onLogin} onRegister={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Child log in' }))
  await userEvent.type(screen.getByLabelText('Login code'), 'ABCDEFGH')
  await userEvent.click(screen.getByRole('button', { name: 'Log in with code' }))
  expect((await screen.findByRole('alert')).textContent).toContain('incorrect, expired or already used')
  await userEvent.click(screen.getByRole('button', { name: 'Log in with code' }))
  expect((await screen.findByRole('alert')).textContent).toContain('2 minutes')
  expect(onLogin).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Back to parent / specialist login' }))
  expect(screen.getByLabelText('Email')).toBeTruthy()
})

test('parent requests a code with JWT and removes the old code if replacement fails', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({
      code: 'ABCDEFGH', expiresAt: new Date(Date.now() + 600000).toISOString(),
    }) })
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Child profile is not accessible' }) })
  vi.stubGlobal('fetch', fetchMock)
  render(<ChildLoginCode childId={3} token="parent-token" />)
  await userEvent.click(screen.getByRole('button', { name: 'Generate child login code' }))
  expect((await screen.findByLabelText('Child login code')).textContent).toBe('ABCDEFGH')
  expect(fetchMock).toHaveBeenCalledWith('/api/children/3/login-code', {
    method: 'POST', headers: { Authorization: 'Bearer parent-token' },
  })
  await userEvent.click(screen.getByRole('button', { name: 'Generate new login code' }))
  expect((await screen.findByRole('alert')).textContent).toContain('not accessible')
  expect(screen.queryByLabelText('Child login code')).toBeNull()
})

