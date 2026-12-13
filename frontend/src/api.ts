export type Session = { accessToken: string; expiresIn: number; organizationName: string }
export type Key = {
  id: string
  name: string
  prefix: string
  createdAt: string
  revokedAt: string | null
}
export type Admission = {
  requestId: string
  admittedAt: string
  path: string
  statusCode: number | null
  latencyMs: number | null
}
export type Usage = {
  month: string
  plan: string
  monthlyPricePaise: number
  requestsPerMinute: number
  activeKeyLimit: number
  monthlyLimit: number
  admitted: number
  remaining: number
  daily: { date: string; admitted: number }[]
}

export function dailyTotals(usage: Pick<Usage, 'month' | 'daily'>, now = new Date()) {
  const [year, month] = usage.month.split('-').map(Number)
  const last =
    now.toISOString().slice(0, 7) === usage.month
      ? now.getUTCDate()
      : new Date(Date.UTC(year, month, 0)).getUTCDate()
  const totals = new Map(usage.daily.map((day) => [day.date, day.admitted]))
  return Array.from({ length: last }, (_, i) => {
    const date = usage.month + '-' + String(i + 1).padStart(2, '0')
    return { date, count: totals.get(date) ?? 0 }
  })
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function api<T>(path: string, token?: string, method = 'GET', body?: object): Promise<T> {
  const response = await fetch('/api/v1' + path, {
    method,
    cache: 'no-store',
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new ApiError(response.status, data?.message || 'Request failed. Please try again.')
  }
  return response.status === 204 ? (undefined as T) : response.json()
}

export function explain(error: unknown) {
  return error instanceof ApiError ? error.message : 'Could not reach MeterFlow. Please retry.'
}
