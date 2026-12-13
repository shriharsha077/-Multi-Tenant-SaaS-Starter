import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, AudioLines, LogOut } from 'lucide-react'
import { api, explain, type Session } from './api'
import Dashboard from './Dashboard'

function Logo() {
  return (
    <div className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-white">
      <AudioLines className="size-8 text-teal-300" strokeWidth={2.6} /> MeterFlow
    </div>
  )
}

function Diagram() {
  return (
    <svg aria-hidden="true" viewBox="0 0 460 215" className="w-full mt-12 hidden lg:block">
      <defs>
        <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#36516a" />
        </pattern>
        <linearGradient id="chip" x2="1" y2="1">
          <stop stopColor="#43ead4" />
          <stop offset="1" stopColor="#119d99" />
        </linearGradient>
      </defs>
      <rect width="460" height="215" fill="url(#dots)" />
      {[35, 107, 179].map((y, i) => (
        <g key={y}>
          <path
            d={
              'M28 ' +
              y +
              ' H90 Q115 ' +
              y +
              ' 138 ' +
              (107 + y) / 2 +
              ' T189 107 H271 Q299 107 322 ' +
              (107 + y) / 2 +
              ' T370 ' +
              y +
              ' H432'
            }
            stroke="#60c9cb"
            strokeWidth="1.5"
            fill="none"
          />
          <circle cx={i === 1 ? 134 : 76} cy={y} r="4" fill="#5df5d4" />
          <circle cx={i === 1 ? 338 : 399} cy={y} r="4" fill="#5df5d4" />
          {[28, 432].map((x) => (
            <rect
              key={x}
              x={x - 11}
              y={y - 11}
              width="22"
              height="22"
              rx="7"
              fill="#162d42"
              stroke="#64cdc5"
            />
          ))}
        </g>
      ))}
      <rect x="180" y="57" width="100" height="100" rx="29" fill="#102438" stroke="#20625f" />
      <rect x="189" y="66" width="82" height="82" rx="21" fill="url(#chip)" />
      <AudioLines x="206" y="83" width="48" height="48" color="#0d2b38" />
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
    <main className="min-h-dvh grid lg:grid-cols-2 bg-white">
      <section className="hero p-6 lg:p-[7vw] lg:flex lg:flex-col lg:justify-between">
        <Logo />
        <div className="hidden lg:block max-w-lg py-14">
          <h1 className="text-5xl xl:text-6xl leading-[1.1] font-extrabold tracking-tight text-white">
            Every request
            <br />
            <span className="text-teal-300">accounted for.</span>
          </h1>
          <p className="mt-5 max-w-sm leading-7 text-slate-300">
            Issue API keys, track usage and check your limits from one console.
          </p>
          <Diagram />
        </div>
        <span className="hidden lg:block font-mono text-xs tracking-widest uppercase text-slate-400">
          MeterFlow / API gateway
        </span>
      </section>
      <section className="flex justify-center items-center px-6 py-10">
        <form className="w-full max-w-sm grid gap-5" onSubmit={submit}>
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">
              {signup ? 'Create a workspace' : 'Welcome back'}
            </h2>
            <p className="mt-2 text-slate-600">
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
              <span className="mt-2 block font-medium text-xs text-slate-500">
                Plans are fixed at signup. All charges are simulated.
              </span>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary py-3!" disabled={busy}>
            {busy ? 'Please wait…' : signup ? 'Create workspace' : 'Sign in'}
            <ArrowRight size={17} />
          </button>
          <p className="text-center text-sm text-slate-600">
            {signup ? 'Already registered?' : 'New to MeterFlow?'}{' '}
            <button
              type="button"
              disabled={busy}
              className="font-bold text-teal-800 hover:underline"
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
      <header className="bg-slate-900">
        <div className="wrap flex h-18 items-center gap-4">
          <Logo />
          <span className="ml-auto truncate text-sm text-slate-200">{session.organizationName}</span>
          <button
            onClick={() => logout(false)}
            aria-label="Sign out"
            className="flex gap-2 items-center text-sm text-white hover:text-teal-300"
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
