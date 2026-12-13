# MeterFlow · Multi-tenant SaaS API gateway

MeterFlow lets organizations issue API keys and track requests to a shared quote service. Redis limits bursts and PostgreSQL enforces monthly quotas across every key in an organization. A React dashboard shows remaining capacity, request outcomes and a simulated monthly fee.

![Dashboard showing three successful requests in a demo workspace](docs/dashboard.png)

## Run locally

Install Docker with Compose v2, Bash and OpenSSL. From the repository root run

```sh
bash scripts/init-env.sh
docker compose up --build -d --wait
```

Open [the dashboard](http://127.0.0.1:3000), choose **Create workspace**, select Free and issue a key. Copy the secret before closing the dialog. Sessions expire after 15 minutes and refreshing the browser tab requires signing in again.

In Bash, enter your key at the hidden prompt. Use the dashboard **Refresh** button to see the new event.

```bash
read -rs -p 'API key ' MF_KEY
printf '\n'
curl -i -H "X-API-Key: $MF_KEY" http://127.0.0.1:3000/gateway/v1/quote
unset MF_KEY
```

Ten calls in one UTC minute exhaust the Free allowance for that minute. The next call returns HTTP 429 and a Retry-After header. Another organization can still use its own allowance.

The setup script preserves an existing ignored .env file. If port 8080 is busy, add API_PORT=18080 to that file. The dashboard proxy still uses port 3000. Stop with `docker compose down` to keep PostgreSQL data.

## Verify locally

See [measured results and test conditions](docs/benchmarks.md) for the baseline, burst and concurrent quota tests.

Run the following checks with Python 3 against the running local stack. Both create disposable accounts. The race test seeds the new Pro workspace with 49,999 units used and sends 20 requests across two keys for the last unit.

```sh
python3 scripts/smoke.py
python3 scripts/quota_race.py
```

For module tests, use Java 21 with Maven 3.9 and Node 22.12 or newer.

```sh
mvn -f backend/pom.xml verify
(cd frontend && npm ci && npm test && npm run build)
```

This demo has one owner per workspace, fixed plans, a single internal service and no real payments. Keep it local until you add TLS, abuse controls for signup and login, and operational monitoring.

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

One Spring Boot process handles both the dashboard and gateway. Spring Security validates owner JWTs. The gateway separately requires an active customer API key. The React client uses TypeScript and Tailwind. Docker Compose runs the demo locally with a fixed internal quote service.

**Why two counters?** Redis absorbs short bursts. PostgreSQL keeps a durable monthly total and usage history in one transaction. Each admitted request costs one unit even if the quote service times out. This rule keeps the database transaction short and makes failures visible. The trade-off is that the monthly counter serializes writes for a busy tenant.
