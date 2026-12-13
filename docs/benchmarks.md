# Local verification · MeterFlow

Tested the implementation in [7afe975](https://github.com/shriharsha077/-Multi-Tenant-SaaS-Starter/commit/7afe975) on 13 December 2026. These are observations from one development environment. They do not establish production capacity.

## Load tests

k6 1.4.2 called the Java 21 backend over the local Docker network on a shared AMD EPYC 7763 host with three available CPUs. PostgreSQL 16, Redis 7 and the Nginx quote fixture ran alongside the gateway. The measurements exclude the browser, public internet and dashboard proxy. The upstream returns a small static JSON document.

| Scenario | HTTP 200 | HTTP 429 | Monthly usage increase |
| --- | ---: | ---: | ---: |
| Enterprise, 10 requests/s for 30 s | 300 | 0 | 300 |
| Free, 100 virtual users making one request each in the same minute | 10 | 90 | 10 |

Baseline latency for successful quote requests was **8.68 ms median** and **38.21 ms p95**. Neither run dropped iterations. An earlier run scheduled an extra request at the 30-second boundary. The checked-in script caps the baseline at 300 calls and verifies the account total after the run.

Follow the [k6 instructions](verification.md#reproducible-k6-runs) with the direct backend address to repeat the workload. Latency varies with host load and network path.

## Correctness checks

- **Last monthly unit** · With a Pro account seeded at 49,999, 20 concurrent calls across two keys produced one success, 19 monthly quota rejections and one history event. Run `python3 scripts/quota_race.py` against the local Compose stack.
- **Isolation** · After ten successful calls and one rejection, a second Free workspace could still call the endpoint. Their dashboards reported 990 and 999 remaining units respectively.
- **Key limit** · Five simultaneous key creations for a new Free workspace produced one active key and four conflicts.
- **Browser** · Chromium completed registration, key creation, three API calls via the test client, dashboard refresh, revocation and sign-out. The dashboard fit a 390-pixel viewport.

The monthly race uses a synthetic counter. The other checks use newly registered accounts. No customer data or paid upstream service is required.
