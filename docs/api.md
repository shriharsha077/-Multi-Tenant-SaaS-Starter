# MeterFlow API contract

This is the proposed v1 interface. JSON uses camelCase, UUIDs for resource IDs and UTC timestamps. Send credentials over HTTPS outside local development. Responses containing credentials use `Cache-Control: no-store`.

## Dashboard

All paths below start with `/api/v1`. Registration and login are public. Other routes require `Authorization: Bearer <accessToken>`. The server validates the JWT signature, issuer, audience and expiry, then resolves the owner's organization from the authenticated subject. Clients cannot select an organization by header, path or body.

| Method and path | Request | Success |
| --- | --- | --- |
| POST /auth/register | email, password, organizationName, plan | 201 creates one organization and its sole owner, then returns a session |
| POST /auth/login | email, password | 200 returns a session |
| POST /keys | name | 201 returns id, name, prefix, createdAt and the one-time secret |
| GET /keys | — | 200 returns an items array of key metadata with revokedAt, excluding secrets and hashes |
| DELETE /keys/{id} | — | 204 revokes a key, including repeat requests for an already revoked key |
| GET /usage | — | 200 returns current UTC month usage, plan and simulated price |
| GET /requests | — | 200 returns the 20 newest admissions as items with requestId, admittedAt, path, statusCode and latencyMs |

Registration example

```json
{"email":"owner@example.com","password":"<user-supplied>","organizationName":"Acme","plan":"FREE"}
```

Accept FREE, PRO or ENTERPRISE at signup. The server sets limits and prices. Return 400 for invalid fields, 409 for duplicate registration or an active key cap, 401 for invalid credentials and 404 for an unknown or foreign key ID.

Session example

```json
{"accessToken":"<signed JWT>","expiresIn":900,"organizationName":"Acme"}
```

Keep the token in memory. Clear it and tenant data on logout or session expiry. After key creation, show the secret once in a copy dialog and refresh the list. Revocation frees an active key slot. Never store the raw key in browser storage or logs.

Usage example

```json
{
  "month":"2026-12",
  "plan":"FREE",
  "monthlyPricePaise":0,
  "requestsPerMinute":10,
  "activeKeyLimit":1,
  "monthlyLimit":1000,
  "admitted":3,
  "remaining":997,
  "daily":[{"date":"2026-12-13","admitted":3}]
}
```

On dashboard load and manual refresh, fetch keys, usage and recent requests. Fill missing elapsed days with zero for the chart. Display the simulated monthly fee in rupees by dividing paise by 100. Usage determines remaining capacity, with no overage charges. A null status or latency indicates an outcome that has yet to be recorded.

## Gateway

An external client calls `GET /gateway/v1/quote` with `X-API-Key: <secret>`. A dashboard JWT cannot authorize this route. A successful call returns 200 and a JSON quote, for example `{"quote":"Stay curious."}`.

Each admitted attempt consumes one monthly unit, including upstream errors and timeouts. A client retry is a new attempt. Authentication failures and quota rejections consume no monthly units.

| HTTP | Error code | Client action |
| --- | --- | --- |
| 401 | INVALID_API_KEY | Check for a missing, invalid or revoked key |
| 429 | RATE_LIMITED or MONTHLY_QUOTA_EXCEEDED | Wait for Retry-After in seconds |
| 503 | DEPENDENCY_UNAVAILABLE | Back off while a gateway dependency recovers |
| 502 or 504 | UPSTREAM_ERROR or UPSTREAM_TIMEOUT | Inspect the request history before retrying |

Return a request ID in the response header `X-Request-Id`. Use the same error shape across both APIs.

```json
{"code":"RATE_LIMITED","message":"Minute limit reached.","requestId":"7aaeb552-c865-4d4f-a8db-864fb15f5310"}
```
