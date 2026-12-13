# PostgreSQL design

One organization owns one login in the MVP. Registration creates both records in one transaction and selects an immutable Free, Pro or Enterprise plan. Seed the plan catalog with Flyway. Store prices in integer paise.

```mermaid
erDiagram
    PLAN ||--o{ ORGANIZATION : governs
    ORGANIZATION ||--|| OWNER_ACCOUNT : has
    ORGANIZATION ||--o{ API_KEY : issues
    ORGANIZATION ||--o{ MONTHLY_USAGE : accumulates
    MONTHLY_USAGE ||--o{ USAGE_EVENT : counts
    API_KEY ||--o{ USAGE_EVENT : authenticates

    PLAN {
        text code PK
        int per_minute
        int monthly_limit
        int key_limit
        int price_paise
    }
    ORGANIZATION {
        uuid id PK
        text name
        text plan_code FK
    }
    OWNER_ACCOUNT {
        uuid organization_id PK,FK
        text email UK
        text password_hash
    }
    API_KEY {
        uuid id PK
        uuid organization_id FK
        text label
        text prefix
        bytea digest UK
        timestamptz created_at
        timestamptz revoked_at
    }
    MONTHLY_USAGE {
        uuid organization_id PK,FK
        date month_start PK
        int used
    }
    USAGE_EVENT {
        uuid request_id PK
        uuid organization_id FK
        date month_start FK
        uuid key_id FK
        timestamptz admitted_at
        text route
        int status_code
        int duration_ms
    }
```

## Constraints and isolation

- Normalize email before enforcing global uniqueness. Hash passwords with bcrypt. Return the random API secret once and persist only its SHA-256 digest and a display prefix. Revoke keys in place to preserve history.
- Require positive limits, nonnegative prices and counts, and the first UTC calendar day for each month bucket. Only revocation time and unfinished event results can be null.
- Resolve the organization from the verified owner session or active key digest. Only login and key authentication need global lookups. Scope all subsequent reads and writes by organization, including key revocation and event completion. Return 404 for foreign resource IDs.
- Add a unique constraint on API_KEY (organization_id, id). Enforce composite foreign keys from each event to its key (organization_id, key_id) and month (organization_id, month_start). A mismatched tenant fails at insertion.
- Index events by (organization_id, admitted_at DESC, request_id DESC) for recent history. For key creation, lock the organization row, count active keys and insert within the same transaction to serialize competing creations.

## Monthly admission

Reuse the gateway request UUID. After Redis allows a request, use the PostgreSQL transaction timestamp in UTC for both the event and month bucket. Inside a short PostgreSQL transaction, lock the active key row for share and recheck its organization and revocation state. Read the limit from the organization's plan. Run this statement using bound parameters.

```sql
INSERT INTO monthly_usage (organization_id, month_start, used)
VALUES (:org, :month, 1)
ON CONFLICT (organization_id, month_start)
DO UPDATE SET used = monthly_usage.used + 1
WHERE monthly_usage.used < :monthly_limit
RETURNING used;
```

An empty result means the quota is exhausted. Return 429 without forwarding. Otherwise insert one usage event and commit before making the upstream call. An insert failure rolls back the increment. A duplicate request UUID must abort the transaction. Never retry forwarding automatically after an uncertain commit.

Record the outcome and duration in a separate update. Timeouts and upstream failures count as admissions. A crash can leave an event with an unknown outcome, which remains counted. A client retry is a new request. The next UTC month starts a fresh row automatically.

**Concurrency check.** With one allowance left and ample minute capacity, send 20 concurrent calls across two keys for one organization. Expect one new event, one forwarded call and 19 quota rejections. Verify another organization can still make a request and a failed event insert leaves its counter unchanged.
