package dev.meterflow.data;

import dev.meterflow.ApiError;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
class UsageController {
    private final JdbcTemplate db;

    UsageController(JdbcTemplate db) {
        this.db = db;
    }

    record Day(LocalDate date, int admitted) {}
    record Usage(String month, String plan, int monthlyPricePaise, int requestsPerMinute,
                 int activeKeyLimit, int monthlyLimit, int admitted, int remaining, List<Day> daily) {}
    record Request(UUID requestId, Instant admittedAt, String path, Integer statusCode, Integer latencyMs) {}
    record History(List<Request> items) {}
    private record Summary(LocalDate start, String plan, int price, int rate, int keys, int limit, int used) {}

    // The counter and daily breakdown must see the same snapshot during concurrent admissions.
    @GetMapping("/usage")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Usage usage(@AuthenticationPrincipal Jwt jwt) {
        UUID org = UUID.fromString(jwt.getSubject());
        Summary summary = db.query("""
                SELECT m.start_date, p.code, p.price_paise, p.per_minute, p.key_limit,
                       p.monthly_limit, coalesce(u.used, 0) AS used
                FROM organization o JOIN plan p ON o.plan_code = p.code
                CROSS JOIN (SELECT date_trunc('month', now() AT TIME ZONE 'UTC')::date AS start_date) m
                LEFT JOIN monthly_usage u ON u.organization_id = o.id AND u.month_start = m.start_date
                WHERE o.id = ?
                """, (rs, i) -> new Summary(rs.getObject("start_date", LocalDate.class),
                        rs.getString("code"), rs.getInt("price_paise"), rs.getInt("per_minute"),
                        rs.getInt("key_limit"), rs.getInt("monthly_limit"), rs.getInt("used")), org)
                .stream().findFirst().orElseThrow(() -> new ApiError(401, "INVALID_TOKEN", "Sign in again."));

        List<Day> daily = db.query("""
                SELECT (admitted_at AT TIME ZONE 'UTC')::date AS day, count(*) AS admitted
                FROM usage_event WHERE organization_id = ? AND month_start = ?
                GROUP BY 1 ORDER BY 1
                """, (rs, i) -> new Day(rs.getObject("day", LocalDate.class), rs.getInt("admitted")),
                org, summary.start());
        return new Usage(YearMonth.from(summary.start()).toString(), summary.plan(), summary.price(),
                summary.rate(), summary.keys(), summary.limit(), summary.used(), summary.limit() - summary.used(), daily);
    }

    @GetMapping("/requests")
    History history(@AuthenticationPrincipal Jwt jwt) {
        return new History(db.query("""
                SELECT request_id, admitted_at, route, status_code, duration_ms
                FROM usage_event WHERE organization_id = ?
                ORDER BY admitted_at DESC, request_id DESC LIMIT 20
                """, (rs, i) -> new Request(rs.getObject("request_id", UUID.class),
                        rs.getTimestamp("admitted_at").toInstant(), rs.getString("route"),
                        rs.getObject("status_code", Integer.class), rs.getObject("duration_ms", Integer.class)),
                UUID.fromString(jwt.getSubject())));
    }
}
