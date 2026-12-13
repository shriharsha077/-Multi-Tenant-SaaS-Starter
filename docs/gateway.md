# Gateway request lifecycle

The Spring Boot gateway exposes `GET /gateway/v1/quote`. All active keys for one organization share its minute and monthly limits. The minute counter measures authenticated attempts. Monthly usage measures admissions, including calls whose upstream later fails.

## Request path

1. **Resolve the tenant.** Generate a server-side request UUID. Require one `X-API-Key`, look up its digest and load the active key, organization and plan. Reject missing, unknown or revoked keys with 401. Ignore client tenant identifiers. Never log or forward credentials.
2. **Check the minute limit.** Run one Redis Lua script. Use Redis TIME to compute the current UTC minute and next boundary. Store the minute and count together under `rate:{organizationId}`. Reset a stale minute, reject when the count reaches the plan limit, otherwise increment and expire the entry at the next boundary. Return seconds until reset for the 429 Retry-After header. Atomic execution prevents two workers taking the last slot. A fixed window permits bursts on either side of a boundary.
3. **Admit and meter.** In a short PostgreSQL transaction, derive the UTC month from the database timestamp. Recheck the active key under a shared row lock and return 401 if revoked. Apply the [conditional upsert](data.md#monthly-admission) to create or increment the counter. Zero rows means 429 with Retry-After until next month. On success, insert one pending usage event with the unique request UUID, organization, key, route and admission time. Commit both writes together. Only a confirmed commit permits forwarding.
4. **Forward once.** Use a configured internal demo service and a fixed quote path. Disable redirects and retries, forward only the request UUID and expected content type, and enforce a two-second deadline. Return validated quote JSON on success, 502 on invalid responses or connection failure and 504 on timeout.
5. **Record the outcome.** Update the existing event by organization and UUID with status and elapsed time in a separate transaction. Keep network I/O outside database locks. If finalization fails, retain the pending event and report the failure in operational logs. Count the event once in usage totals.

## Failure and concurrency checks

| Scenario | Expected behavior |
| --- | --- |
| One Free key issues 20 calls within one minute with a shared limit of 10 and ample monthly capacity | Exactly 10 admissions and 10 rate rejections with a healthy upstream |
| Two callers race for one monthly slot with minute capacity | One committed event and one upstream call. The rejected attempt still consumes a minute slot |
| Redis or PostgreSQL unavailable before confirmed admission | Return 503 without forwarding. Do not refund the Redis slot or retry an uncertain commit |
| Process crashes after commit | A pending event can remain even if forwarding never began. A fresh client request counts separately |
| Upstream times out | One 504 event, one monthly unit consumed, no automatic retry |

Redis data loss can reset a minute window early. PostgreSQL retains the monthly limit across that reset. The design guarantees a durable record per admission, with no guarantee of exactly-once upstream delivery.
