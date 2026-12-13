# Verification and demo release

This is a test plan. Record results against a commit only after running the tests.

## Local environment and CI

Use Docker Compose for PostgreSQL, Redis, a deterministic quote service, the Spring Boot gateway and the React dashboard. Expose only the dashboard and gateway on localhost. Supply local secrets via an ignored environment file. Wait for dependency health checks and database migrations before running a smoke test.

On pull requests and pushes to main, run two GitHub Actions jobs in parallel.

- **Backend** — Run JUnit with Java 21 and the Maven wrapper. Use real PostgreSQL and Redis containers for integration tests. Stub the upstream with controllable responses and a request counter.
- **Dashboard** — Use the locked npm dependencies, type-check, run component tests and build the production bundle. Cover empty usage, one-time key display and expired sessions.

After both pass, build the Compose stack on a clean runner. Register a disposable owner, create a key and call `GET /gateway/v1/quote` with `X-API-Key`. Verify a successful response and one recorded admission. Always tear down the disposable stack. Redact passwords, tokens and raw keys from output and artifacts.

## Integration test matrix

Use independent fixtures per test and control UTC time at boundaries. Check the upstream counter as well as the HTTP response.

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

Run manually against the local stack with a healthy stub. Use a fresh Enterprise tenant for the baseline and a fresh Free tenant for the throttle test and pass the key through an environment variable.

1. **Baseline** — Send 10 requests per second for 30 seconds. Require 300 successful calls, zero dropped iterations and a matching monthly delta. Capture p50 and p95 latency for successful calls.
2. **Throttle** — Start just after a UTC minute begins. Send 100 requests concurrently against a fresh Free tenant. Require 10 successes and 90 rate-limit responses in the same minute. Check exactly 10 forwards and 10 usage events.

Record commit, hardware, tool versions, duration, response counts, dropped iterations, throughput and latency. Keep expected rejections separate from successful latency. These runs validate behavior at a known load and do not establish maximum capacity.

## Release checklist

- [ ] A fresh checkout starts locally using the README and sample configuration.
- [ ] CI and the integration matrix pass. Save sanitized k6 evidence before claiming performance.
- [ ] In a two-minute demo, issue a Free key, show a successful quote, exhaust its minute allowance, then show another tenant still working. Refresh both dashboards to compare totals.
- [ ] Record the demo with secrets hidden and simulated prices clearly labeled. Skip public hosting if time runs short.
