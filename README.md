# MeterFlow · Multi-tenant SaaS API gateway

**Design stage** · Five-day MVP · Application code and benchmark results are pending.

Two companies use the same quote API. When one exhausts its quota, the other should still get a quote. MeterFlow will demonstrate that guarantee under concurrent traffic and show each company how many requests it used.

## Design guide

| Question | Document |
|---|---|
| What can we deliver in 25 hours? | [Product requirements and roadmap](docs/product.md) |
| What can users and clients call? | [API and dashboard contracts](docs/api.md) |
| How do tenants share a database safely? | [Data model and ER diagram](docs/data.md) |
| What happens when requests race or a service fails? | [Gateway internals](docs/gateway.md) |
| How do we prove the design works? | [Verification and delivery](docs/verification.md) |

## System design

```mermaid
flowchart LR
    UI[React dashboard] -->|Bearer JWT| Admin
    Client[Customer application] -->|X-API-Key| Gateway
    subgraph App[Java 21 · Spring Boot]
        Admin[Account and key management]
        Gateway[Gateway]
        Meter[Quota and metering]
        Gateway --> Meter
    end
    Admin --> PG[(PostgreSQL)]
    Gateway -->|Key lookup| PG
    Gateway -->|Minute limit| Redis[(Redis)]
    Meter -->|Monthly admission and usage| PG
    Gateway -->|After commit| Demo[Internal quote service]
```

One Spring Boot process handles both the dashboard and gateway. Two Spring Security filter chains keep user tokens and customer API keys separate. The React client uses TypeScript and Tailwind. Docker Compose runs the demo locally with a fixed internal quote service.

**Why two counters?** Redis absorbs short bursts. PostgreSQL keeps a durable monthly total and usage history in one transaction. Each admitted request costs one unit even if the quote service times out. This rule keeps the database transaction short and makes failures visible. The trade-off is that the monthly counter serializes writes for a busy tenant.

## First implementation milestone

Start PostgreSQL and Redis with Compose, run the first schema migration and verify Spring Boot can reach both. Then connect one registration, one key and one quote end to end before building charts. Keep the second tenant in the test fixture from day one.
