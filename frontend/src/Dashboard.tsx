import { useEffect, useRef, useState } from 'react'
import { Activity, Copy, KeyRound, Plus, RefreshCw } from 'lucide-react'
import { api, ApiError, dailyTotals, explain, type Admission, type Key, type Usage } from './api'

const number = (n: number) => n.toLocaleString('en-US')
const dateLabel = (date: string) =>
  new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

function UsagePanel({ usage }: { usage: Usage }) {
  const days = dailyTotals(usage)
  const max = Math.max(...days.map((d) => d.count), 1)
  const [selected, select] = useState<number>()
  const day = days[selected ?? days.length - 1] ?? days[0]
  const month = new Date(usage.month + '-01').toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return (
    <section className="grid gap-5 md:grid-cols-3">
      <div className="panel md:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>
            <Activity size={19} /> Admitted requests
          </h2>
          <span className="sub">{month} UTC</span>
        </div>
        <div className="flex flex-wrap items-end gap-2 justify-between mt-4">
          <p>
            <strong className="text-4xl font-extrabold tracking-tight">{number(usage.admitted)}</strong>
            <span className="text-slate-500"> / {number(usage.monthlyLimit)}</span>
          </p>
          <p className="font-mono text-xs text-teal-800">
            {dateLabel(day.date)} · {number(day.count)}
          </p>
        </div>
        <div className="chart" onMouseLeave={() => select(undefined)}>
          {days.map(({ date, count }, i) => (
            <button
              key={date}
              aria-label={date + ', ' + count + ' admitted requests'}
              className="group flex-1 max-w-12 flex items-end h-full"
              onFocus={() => select(i)}
              onMouseEnter={() => select(i)}
              onClick={() => select(i)}
            >
              <span
                className={
                  'block w-full rounded-t-sm group-hover:bg-teal-500 ' +
                  (count ? 'bg-teal-700' : 'bg-slate-300')
                }
                style={{ height: count ? Math.max((count / max) * 100, 4) + '%' : 3 }}
              />
            </button>
          ))}
        </div>
        <div className="flex justify-between sub mt-2">
          <span>{dateLabel(days[0].date)}</span>
          {days.length > 1 && <span>{dateLabel(days.at(-1)!.date)}</span>}
        </div>
      </div>
      <section className="panel flex flex-col gap-4">
        <h2>
          Plan <span className="pill">{usage.plan}</span>
        </h2>
        <dl className="grid gap-4 text-sm text-slate-600">
          <div>
            <dt>Remaining requests</dt>
            <dd>{number(usage.remaining)}</dd>
          </div>
          <div>
            <dt>Requests per minute</dt>
            <dd>{number(usage.requestsPerMinute)}</dd>
          </div>
          <div>
            <dt>Monthly fee</dt>
            <dd>₹{number(usage.monthlyPricePaise / 100)}</dd>
          </div>
        </dl>
        <p className="sub mt-auto border-t border-slate-100 pt-3">
          Simulated fee. Every admitted call counts, including upstream errors.
        </p>
      </section>
    </section>
  )
}

function History({ items }: { items: Admission[] }) {
  return (
    <section className="panel">
      <h2>Recent requests</h2>
      {!items.length ? (
        <p className="mt-4 text-sm text-slate-600">
          No admitted requests yet. Call the gateway, then refresh to see your results.
        </p>
      ) : (
        <div className="mt-3 overflow-auto">
          <table className="min-w-[640px] w-full">
            <thead>
              <tr>
                <th>Admitted (UTC)</th>
                <th>Path</th>
                <th>Status</th>
                <th>Latency</th>
                <th>Request ID</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.requestId}>
                  <td>
                    {dateLabel(row.admittedAt)} · {new Date(row.admittedAt).toISOString().slice(11, 19)}
                  </td>
                  <td>{row.path}</td>
                  <td>
                    <span
                      className={row.statusCode && row.statusCode < 400 ? 'pill' : 'text-orange-800'}
                    >
                      {row.statusCode ?? 'Pending'}
                    </span>
                  </td>
                  <td>{row.latencyMs == null ? '—' : row.latencyMs + ' ms'}</td>
                  <td title={row.requestId}>{row.requestId.slice(0, 8)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

type Snapshot = { usage: Usage; keys: Key[]; requests: Admission[] }
type Modal = { kind: 'create' } | { kind: 'saved'; secret: string } | { kind: 'revoke'; key: Key }

export default function Dashboard({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [data, setData] = useState<Snapshot>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<Modal>()
  const [copied, setCopied] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const active = data?.keys.filter((k) => !k.revokedAt).length ?? 0

  async function update(action?: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await action?.()
      const [usage, keys, requests] = await Promise.all([
        api<Usage>('/usage', token),
        api<{ items: Key[] }>('/keys', token),
        api<{ items: Admission[] }>('/requests', token),
      ])
      setData({ usage, keys: keys.items, requests: requests.items })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onExpired()
      else setError(explain(err))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void update()
  }, [token])
  useEffect(() => {
    if (modal) dialog.current?.showModal()
    else dialog.current?.close()
  }, [modal])
  function dismiss() {
    setModal(undefined)
    setCopied('')
  }

  return (
    <main className="wrap grid gap-5 py-8">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Overview</h1>
        <button className="secondary" disabled={busy} onClick={() => update()}>
          <RefreshCw size={15} className={busy ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>
      {error && !modal && <p role="alert">{error}</p>}
      {!data && busy && <p role="status">Loading usage…</p>}
      {data && (
        <>
          <UsagePanel usage={data.usage} />
          <section className="panel">
            <div className="flex items-center gap-3 flex-wrap">
              <h2>
                <KeyRound size={18} /> API keys
              </h2>
              <span className="sub">
                {active} of {data.usage.activeKeyLimit} active
              </span>
              <button
                className="primary ml-auto"
                disabled={busy || active >= data.usage.activeKeyLimit}
                onClick={() => {
                  setError('')
                  setModal({ kind: 'create' })
                }}
              >
                <Plus size={16} /> Create key
              </button>
            </div>
            <p className="sub mt-3">
              Send your key in the <code>X-API-Key</code> header to <code>GET /gateway/v1/quote</code>.
            </p>
            {!active && <p className="mt-4 text-sm">Create a key to make your first API call.</p>}
            {data.keys.map((key) => (
              <div
                key={key.id}
                className="flex gap-x-6 gap-y-2 flex-wrap items-center border-t border-slate-100 mt-4 pt-4 text-sm"
              >
                <strong className="break-all">{key.name}</strong>
                <code>{key.prefix}…</code>
                <span className="sub">Created {dateLabel(key.createdAt)}</span>
                {key.revokedAt ? (
                  <span className="sub ml-auto">Revoked</span>
                ) : (
                  <button
                    className="ml-auto text-red-700 font-bold hover:underline"
                    disabled={busy}
                    onClick={() => {
                      setError('')
                      setModal({ kind: 'revoke', key })
                    }}
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </section>
          <History items={data.requests} />
        </>
      )}
      <dialog
        ref={dialog}
        className="panel m-auto max-w-md w-[92vw] backdrop:bg-slate-950/60"
        aria-labelledby="modal-title"
        onCancel={(e) => {
          e.preventDefault()
          if (!busy) dismiss()
        }}
      >
        {modal?.kind === 'create' && (
          <form
            className="grid gap-5"
            onSubmit={(e) => {
              e.preventDefault()
              const name = new FormData(e.currentTarget).get('name')
              void update(async () => {
                const { secret } = await api<{ secret: string }>('/keys', token, 'POST', { name })
                setModal({ kind: 'saved', secret })
              })
            }}
          >
            <h2 id="modal-title">Create API key</h2>
            <label>
              Key name
              <input name="name" required maxLength={80} placeholder="Development" />
            </label>
            <div className="flex gap-3 justify-end">
              <button className="secondary" disabled={busy} type="button" onClick={dismiss}>
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                Generate key
              </button>
            </div>
          </form>
        )}
        {modal?.kind === 'saved' && (
          <div className="grid gap-4">
            <h2 id="modal-title">Save your API key</h2>
            <p className="text-sm">
              Copy this secret now. You cannot view it again after closing this window.
            </p>
            <code className="break-all select-all bg-slate-100 p-4 rounded-lg">{modal.secret}</code>
            <div className="flex justify-end gap-3">
              <button
                className="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(modal.secret)
                    setCopied('Copied')
                  } catch {
                    setCopied('Select and copy the key manually.')
                  }
                }}
              >
                <Copy size={15} /> Copy key
              </button>
              <button className="primary" onClick={dismiss}>
                Done
              </button>
            </div>
            {copied && <p role="status">{copied}</p>}
          </div>
        )}
        {modal?.kind === 'revoke' && (
          <div className="grid gap-4">
            <h2 id="modal-title">Revoke API key?</h2>
            <p className="break-words">
              Clients using <strong>{modal.key.name}</strong> will immediately lose access. This cannot
              be undone.
            </p>
            <div className="flex justify-end gap-3">
              <button className="secondary" disabled={busy} onClick={dismiss}>
                Cancel
              </button>
              <button
                className="primary bg-red-700!"
                disabled={busy}
                onClick={() =>
                  update(async () => {
                    await api('/keys/' + modal.key.id, token, 'DELETE')
                    dismiss()
                  })
                }
              >
                Revoke key
              </button>
            </div>
          </div>
        )}
        {error && modal && (
          <p role="alert" className="mt-4">
            {error}
          </p>
        )}
      </dialog>
    </main>
  )
}
