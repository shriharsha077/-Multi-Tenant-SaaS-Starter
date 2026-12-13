# Verification and demo release

This is a test plan. Record results against a commit only after running the tests.

## Local environment and CI

Use Docker Compose for PostgreSQL, Redis, a deterministic quote service, the Spring Boot gateway and the React dashboard. Expose only the dashboard and gateway on localhost. Supply local secrets via an ignored environment file. Wait for dependency health checks and database migrations before running a smoke test.

On pushes and pull requests, GitHub Actions runs two jobs in parallel.

- **Backend** — Run Maven verification on Java 21. The subsequent smoke job uses real PostgreSQL and Redis containers.
- **Dashboard** — Use the locked npm dependencies, type-check, run component tests and build the production bundle. Cover empty usage, one-time key display and expired sessions.

After both pass, build the Compose stack on a clean runner. Run `python3 scripts/smoke.py` to register two disposable owners, create a key and call `GET /gateway/v1/quote` with `X-API-Key`. Verify a successful response and one recorded admission. Always tear down the disposable stack. Redact passwords, tokens and raw keys from output and artifacts.

## Integration test matrix

This matrix includes cases beyond the smoke test. Use independent fixtures per test, a controllable upstream stub for failures and a controlled clock for boundary tests. Check the upstream counter as well as the HTTP response.

| Case | Expected result |
|---|---|
| Register two owners with different plans | Each sees only their organization, plan, keys and usage. Owner B cannot revoke A’s key, and A can still use it. |
| Missing, unknown or revoked key | 401, zero forwards and no monthly usage increment. |
| Free tenant, 11 calls in one fresh minute | Ten succeed and one returns 429. A second tenant can still call. At the next UTC minute the first tenant can call again. |
| Pro tenant with two keys and one monthly call left | Release 20 concurrent calls across both keys with ample minute capacity. Exactly one reaches the upstream, 19 return 429 and the monthly total reaches 50,000 with one new event. |
| UTC month rollover | First admission in the new month counts as one. Prior month usage remains intact. |
| Upstream returns 500 or times out | Each admitted request consumes one monthly unit and leaves one event with its outcome. No automatic retry. |
| Redis unavailable or database admission fails before commit | Return 503 without forwarding. No new committed usage. |

## Reproducible k6 runs

Run manually against the local stack with a healthy stub. Each run registers a fresh organization, creates a key in memory and revokes it during teardown. The organization remains in the local database.

```sh
k6 run scripts/benchmark.js
k6 run -e MODE=throttle scripts/benchmark.js
```

The default target is `http://127.0.0.1:3000`. Set `-e BASE_URL=http://127.0.0.1:8080` to measure the backend directly.

1. **Baseline** — Use an Enterprise account to send 10 requests per second for 30 seconds. Require 300 successful calls, zero dropped iterations and a matching monthly delta. Capture p50 and p95 latency for successful calls.
2. **Throttle** — Start just after a UTC minute begins. Send 100 requests concurrently against a fresh Free tenant. Require 10 successes and 90 rate-limit responses in the same minute. Check exactly 10 forwards and 10 usage events.

Record commit, hardware, tool versions, duration, response counts, dropped iterations, throughput and latency. Keep expected rejections separate from successful latency. These runs validate behavior at a known load and do not establish maximum capacity.

## Release checklist

- [ ] A fresh checkout starts locally using the README and generated environment file.
- [ ] CI and the integration matrix pass. Save sanitized k6 evidence before claiming performance.
- [ ] In a two-minute demo, issue a Free key, show a successful quote, exhaust its minute allowance, then show another tenant still working. Refresh both dashboards to compare totals.
- [ ] Record the demo with secrets hidden and simulated prices clearly labeled. Skip public hosting if time runs short.
