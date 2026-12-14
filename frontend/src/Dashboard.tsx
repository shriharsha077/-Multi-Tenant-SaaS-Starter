import { useEffect, useRef, useState } from 'react'
import { Copy, Plus, RefreshCw } from 'lucide-react'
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
  const percent = Math.min(100, usage.admitted / usage.monthlyLimit * 100)
  return (
    <section className="ledger">
      <div className="meter">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="index">Admitted requests</h2>
          <span className="index">{month} UTC</span>
        </div>
        <div className="readout">
          <strong>{number(usage.admitted)}</strong>
          <span> / {number(usage.monthlyLimit)}</span>
        </div>
        <svg className="w-full" viewBox="0 0 500 40" role="img" aria-label={number(usage.admitted) + ' requests used'}>
          {Array.from({length:100}, (_,i) =>
            <path key={i} d={'M' + (i * 5 + 2.5) + ' 0v' + (i % 10 ? 28 : 38)}
              stroke={i < percent ? '#d34b1a' : '#c8c3b5'} strokeWidth="3"/>
          )}
          <path d={'M' + Math.min(498, Math.max(2, percent * 5)) + ' 0v40'} stroke="#23221e" strokeWidth="3"/>
        </svg>
        <div className="flex justify-between sub mt-2">
          <span>{percent > 0 && percent < 0.01 ? '<0.01' : number(percent)}% used</span>
          <span>{number(usage.remaining)} remaining</span>
        </div>
        <div className="flex justify-between index mt-7">
          <span>Daily volume</span>
          <span className="accent">{dateLabel(day.date)} · {number(day.count)}</span>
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
                  'block w-full group-hover:bg-orange-600 ' +
                  (count ? 'bg-stone-800' : 'bg-stone-400')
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
      <section className="tariff">
        <h2 className="index">
          Subscription <span>{usage.plan}</span>
        </h2>
        <dl className="grid text-sm">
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
        <p className="mt-auto pt-6 leading-5 text-xs text-stone-300">
          Simulated fee. Every admitted call counts, including upstream errors.
        </p>
      </section>
    </section>
  )
}

function History({ items }: { items: Admission[] }) {
  return (
    <section className="panel">
      <h2><span className="index accent">03 /</span> Recent requests</h2>
      {!items.length ? (
        <p className="mt-4 text-sm muted">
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
                      className={row.statusCode && row.statusCode < 400 ? 'text-emerald-800' : 'text-orange-800'}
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
        <h1 className="display"><span className="index accent mr-3">01 /</span>Overview</h1>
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
                <span className="index accent">02 /</span> API keys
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
                className="flex gap-x-6 gap-y-2 flex-wrap items-center border-t border-stone-300 mt-4 pt-4 text-sm"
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
        className="panel m-auto max-w-md w-[92vw] backdrop:bg-stone-950/60"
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
            <code className="break-all select-all bg-stone-200 p-4">{modal.secret}</code>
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
