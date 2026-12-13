// Run with k6 run scripts/benchmark.js or k6 run -e MODE=throttle scripts/benchmark.js
import http from 'k6/http';
import execution from "k6/execution";
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import crypto from 'k6/crypto';
import encoding from 'k6/encoding';

const base = __ENV.BASE_URL || 'http://127.0.0.1:3000';
const throttle = __ENV.MODE === 'throttle';
const expected = throttle ? 10 : 300;
const successes = new Counter('quotes');
const rejections = new Counter('rate_rejections');
const latency = new Trend('successful_latency', true);

export const options = {
  scenarios: {
    quotes: throttle
      ? { executor: 'per-vu-iterations', vus: 100, iterations: 1, maxDuration: '25s' }
      : { executor: 'constant-arrival-rate', rate: 10, timeUnit: '1s',
          duration: '30s', preAllocatedVUs: 15, maxVUs: 40 },
  },
  thresholds: {
    quotes: [`count==${expected}`],
    rate_rejections: [throttle ? 'count==90' : 'count==0'],
    checks: ['rate==1'],
    dropped_iterations: ['count==0'],
  },
};

export function setup() {
  const random = () => encoding.b64encode(crypto.randomBytes(18), 'rawurl');
  const headers = { 'Content-Type': 'application/json' };
  const signup = http.post(base + '/api/v1/auth/register', JSON.stringify({
    email: random() + '@example.com', password: random(), organizationName: 'Benchmark',
    plan: throttle ? 'FREE' : 'ENTERPRISE',
  }), { headers });
  if (signup.status !== 201) throw new Error('Registration failed: ' + signup.status);
  headers.Authorization = 'Bearer ' + signup.json('accessToken');
  const key = http.post(base + '/api/v1/keys', JSON.stringify({ name: 'k6' }), { headers });
  if (key.status !== 201) throw new Error('Key creation failed: ' + key.status);
  const seconds = new Date().getUTCSeconds();
  if (throttle && seconds >= 45) sleep(61 - seconds);
  return { headers, secret: key.json('secret'), id: key.json('id') };
}

export default function ({ secret }) {
  // The timer can schedule an extra iteration at the exact 30-second boundary.
  if (!throttle && execution.scenario.iterationInTest >= expected) return;
  const res = http.get(base + '/gateway/v1/quote', {
    headers: { 'X-API-Key': secret },
    responseCallback: http.expectedStatuses(...(throttle ? [200, 429] : [200])),
  });
  const ok = res.status === 200 && res.json('quote') === 'Stay curious.';
  const limited = throttle && res.status === 429 && res.json('code') === 'RATE_LIMITED';
  successes.add(ok ? 1 : 0);
  rejections.add(limited ? 1 : 0);
  if (ok) latency.add(res.timings.duration);
  check(res, { 'valid quote or expected throttle': () => ok || limited });
}

export function teardown({ headers, id }) {
  const usage = http.get(base + '/api/v1/usage', { headers });
  check(usage, { 'monthly count matches admissions': r => r.status === 200 && r.json('admitted') === expected });
  http.del(base + '/api/v1/keys/' + id, null, { headers });
}
