import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, LogOut } from 'lucide-react'
import { api, explain, type Session } from './api'
import Dashboard from './Dashboard'

function Logo() {
  return (
    <div className="brand">
      <svg width="36" height="32" viewBox="0 0 36 32" fill="currentColor" aria-hidden="true">
        <path d="M0 29V13L9 4v25zm12 0V13l9-9v25z" />
        <path d="M24 29V13l9-9v25z" fill="#df5023"/>
      </svg>
      MeterFlow
    </div>
  )
}

function Diagram() {
  return (
    <svg aria-hidden="true" viewBox="0 0 510 265" className="w-full">
      <circle cx="255" cy="212" r="201" stroke="#a7a59b" fill="none" strokeDasharray="3 4"/>
      <path d="M10 212h490M255 0v252" stroke="#aaa69a" strokeDasharray="3 4" />
      {Array.from({length: 101}, (_, i) => (
        <path key={i} transform={'rotate(' + (i * 1.8 - 90) + ' 255 212)'}
          d={i % 10 === 0 ? 'M255 15v67' : 'M255 23v59'}
          stroke={i < 69 ? '#dc4e1f' : '#26251e'} strokeWidth={i % 10 ? 2.6 : 4} />
      ))}
      <path d="M55 212h400M142 212a113 113 0 0 1 226 0" fill="none" stroke="#25241f"/>
      <path d="M242 204L354 62 268 221Z" fill="#25241f"/>
      <circle cx="255" cy="212" r="23" fill="#25241f"/>
      <circle cx="255" cy="212" r="8" fill="#f7f4eb"/>
      <g fontFamily="monospace" fontSize="12" fill="#25241f">
        <text x="55" y="236">000</text><text x="432" y="236">100</text>
        <text x="8" y="18">+</text><text x="492" y="18">+</text>
      </g>
    </svg>
  )
}

function Auth({ onSession, expired }: { onSession: (s: Session) => void; expired: boolean }) {
  const [signup, setSignup] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(expired ? 'Session expired. Sign in again.' : '')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    try {
      onSession(await api<Session>(signup ? '/auth/register' : '/auth/login', undefined, 'POST', fields))
    } catch (err) {
      setError(explain(err))
      setBusy(false)
    }
  }
  return (
    <main className="cover">
      <section className="hero">
        <div className="masthead">
          <Logo />
          <span className="index">API gateway</span>
        </div>
        <div className="poster">
          <h1>Every request<br/><em>accounted for.</em></h1>
          <Diagram />
          <div className="index flex justify-between border-t pt-3">
            <span>Fig. 01</span>
            <span>Request meter</span>
            <span>MF / 01</span>
          </div>
        </div>
      </section>
      <section className="flex justify-center items-center px-6 py-10">
        <form className="w-full max-w-sm grid gap-5" onSubmit={submit}>
          <div>
            <p className="index accent mb-4">Developer console</p>
            <h2 className="display">
              {signup ? 'Create a workspace' : 'Welcome back'}
            </h2>
            <p className="mt-2 muted">
              {signup ? 'Set up your organization and choose a plan.' : 'Sign in to your API console.'}
            </p>
          </div>
          {signup && (
            <label>
              Organization name
              <input
                name="organizationName"
                required
                maxLength={100}
                placeholder="Acme"
                autoComplete="organization"
              />
            </label>
          )}
          <label>
            Email address
            <input
              type="email"
              name="email"
              required
              placeholder="you@company.com"
              autoComplete="username"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              required
              minLength={signup ? 8 : undefined}
              placeholder={signup ? 'At least 8 characters' : 'Enter your password'}
              autoComplete={signup ? 'new-password' : 'current-password'}
            />
          </label>
          {signup && (
            <label>
              Monthly plan
              <select name="plan">
                <option value="FREE">Free · 1,000 requests · ₹0</option>
                <option value="PRO">Pro · 50,000 requests · ₹499</option>
                <option value="ENTERPRISE">Enterprise · 500,000 requests · ₹1,999</option>
              </select>
              <span className="mt-2 block font-medium text-xs muted">
                Plans are fixed at signup. All charges are simulated.
              </span>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary py-3!" disabled={busy}>
            {busy ? 'Please wait…' : signup ? 'Create workspace' : 'Sign in'}
            <ArrowRight size={17} />
          </button>
          <p className="text-center text-sm muted">
            {signup ? 'Already registered?' : 'New to MeterFlow?'}{' '}
            <button
              type="button"
              disabled={busy}
              className="font-bold accent hover:underline"
              onClick={() => {
                setSignup(!signup)
                setError('')
              }}
            >
              {signup ? 'Sign in' : 'Create workspace'}
            </button>
          </p>
        </form>
      </section>
    </main>
  )
}

export default function App() {
  const [session, setSession] = useState<Session>()
  const [expired, setExpired] = useState(false)
  function logout(timeout: boolean) {
    setSession(undefined)
    setExpired(timeout)
  }
  useEffect(() => {
    if (!session) return
    const timer = setTimeout(() => logout(true), session.expiresIn * 1000)
    return () => clearTimeout(timer)
  }, [session])
  if (!session) return <Auth expired={expired} onSession={setSession} />
  return (
    <>
      <header className="mast">
        <div className="wrap flex h-18 items-center gap-4">
          <Logo />
          <span className="ml-auto truncate text-sm font-mono">{session.organizationName}</span>
          <button
            onClick={() => logout(false)}
            aria-label="Sign out"
            className="flex gap-2 items-center text-sm hover:underline"
          >
            <LogOut size={17} />
            <span className="hidden sm:block">Sign out</span>
          </button>
        </div>
      </header>
      <Dashboard token={session.accessToken} onExpired={() => logout(true)} />
    </>
  )
}
