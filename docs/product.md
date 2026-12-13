# MeterFlow · Product requirements

**Five-day MVP** · 25 focused hours · Local demo · No paid services required

An API provider wants to let multiple organizations use the same service without sharing data or consuming each other’s allowance. An organization owner should be able to issue a key, make a request and explain the resulting usage from the dashboard.

## Product decisions

- Registration creates one organization with one owner. The owner chooses a fixed plan at signup, signs in to manage keys and sees only that organization's activity.
- A client calls `GET /gateway/v1/quote` with an API key. All active keys for an organization share its limits. Revoking a key frees its slot and preserves past usage.
- An admitted request consumes one monthly unit even if the upstream service fails. Denied requests consume zero monthly units. A client retry is a new request. The dashboard labels the count **Admitted requests** so owners can reconcile errors with usage.
- Show the current UTC month's usage, remaining quota, recent request outcomes and simulated monthly fee. The fee stays fixed. There are no overages or real charges.

| Plan | Requests per minute | Requests per UTC month | Active keys | Monthly fee |
| --- | ---: | ---: | ---: | ---: |
| Free | 10 | 1,000 | 1 | ₹0 |
| Pro | 100 | 50,000 | 5 | ₹499 |
| Enterprise | 1,000 | 500,000 | 20 | ₹1,999 |

Team invitations, changing plans, custom upstream URLs and payment processing are outside this release. Cut charts and public hosting first if the schedule slips.

## Work budget

These are estimates for one developer. Each row ends with a check that unblocks the next day.

| Day | Allocation | Exit check |
| --- | --- | --- |
| 1 | Design and contracts 2h · Compose and scaffolding 3h | A clean checkout starts the local dependencies, API and web shell. |
| 2 | Registration and login 2h · Tenant isolation and keys 3h | Two owners can issue keys and cannot manage each other's keys. |
| 3 | Gateway and demo upstream 2h · Limits and metering 3h | A real request reaches the upstream and a rejected one never does. |
| 4 | Owner dashboard 3h · Usage and fee display 2h | The owner can complete the demo below with a browser and an HTTP client. |
| 5 | Integration and load tests 2h · CI 1h · Setup guide and demo rehearsal 2h | Repeat the demo from a clean checkout and publish measured results with test conditions. |

## Two-minute demo

1. Prepare two fresh Free organizations, A and B. Issue one key each. Show that the full secret disappears after creation.
2. Send 11 calls for A within one fresh minute window against a healthy upstream. Show 10 successes and one HTTP 429. Send a call for B and show HTTP 200.
3. Refresh both dashboards. A has 990 monthly requests left and B has 999. Point out that their histories are separate.
4. Revoke A's key and call again. Show HTTP 401 and unchanged usage. Keep the keys out of the recording.

## Release checks

- [ ] The Free plan refuses a second active key. Two simultaneous creation attempts against an empty Free account produce only one active key.
- [ ] B cannot list or revoke A's keys or read A's activity, even with a known resource ID.
- [ ] With one monthly unit left and sufficient minute capacity, 10 simultaneous valid calls admit exactly one request. The other nine return HTTP 429. The next UTC month starts with a fresh allowance.
- [ ] A simulated upstream failure increments admitted usage once and appears as a failure. Invalid and revoked keys never reach the upstream.
- [ ] The setup guide includes a repeatable test command, workload, environment, latency percentiles and separate counts for successful, throttled and failed requests. Only measured results go on the résumé.
