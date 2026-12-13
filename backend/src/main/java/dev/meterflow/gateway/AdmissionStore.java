package dev.meterflow.gateway;

import dev.meterflow.ApiError;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
class AdmissionStore {
    record Credential(UUID organization, UUID key, int perMinute) {}

    private final JdbcTemplate db;

    AdmissionStore(JdbcTemplate db) {
        this.db = db;
    }

    static ApiError invalidKey() {
        return new ApiError(401, "INVALID_API_KEY", "A valid API key is required.");
    }

    Credential resolve(byte[] secret) {
        byte[] digest;
        try {
            digest = MessageDigest.getInstance("SHA-256").digest(secret);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
        return db.query("""
                SELECT k.organization_id, k.id, p.per_minute
                FROM api_key k JOIN organization o ON o.id = k.organization_id
                JOIN plan p ON p.code = o.plan_code
                WHERE k.digest = ? AND k.revoked_at IS NULL
                """, (rs, row) -> new Credential(rs.getObject(1, UUID.class),
                    rs.getObject(2, UUID.class), rs.getInt(3)), digest)
                .stream().findFirst().orElseThrow(AdmissionStore::invalidKey);
    }

    // Return seconds to reset on rejection and zero after a successful admission.
    @Transactional
    public long admit(Credential key, UUID requestId) {
        int limit = db.query("""
                SELECT p.monthly_limit
                FROM api_key k JOIN organization o ON o.id = k.organization_id
                JOIN plan p ON p.code = o.plan_code
                WHERE k.organization_id = ? AND k.id = ? AND k.revoked_at IS NULL
                FOR SHARE OF k
                """, (rs, row) -> rs.getInt(1), key.organization(), key.key())
                .stream().findFirst().orElseThrow(AdmissionStore::invalidKey);

        // PostgreSQL now() is constant throughout this transaction, even at month rollover.
        var admitted = db.query("""
                INSERT INTO monthly_usage (organization_id, month_start, used)
                VALUES (?, date_trunc('month', now() AT TIME ZONE 'UTC')::date, 1)
                ON CONFLICT (organization_id, month_start)
                DO UPDATE SET used = monthly_usage.used + 1
                WHERE monthly_usage.used < ?
                RETURNING month_start
                """, (rs, row) -> rs.getObject(1, java.time.LocalDate.class), key.organization(), limit);
        if (admitted.isEmpty()) {
            return db.queryForObject("""
                    SELECT ceil(extract(epoch FROM
                        date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month'
                        - (now() AT TIME ZONE 'UTC')))::bigint
                    """, Long.class);
        }
        db.update("""
                INSERT INTO usage_event (request_id, organization_id, month_start, key_id, route, admitted_at)
                VALUES (?, ?, ?, ?, '/gateway/v1/quote', now())
                """, requestId, key.organization(), admitted.getFirst(), key.key());
        return 0;
    }

    void complete(UUID organization, UUID requestId, int status, int durationMs) {
        db.update("""
                UPDATE usage_event SET status_code = ?, duration_ms = ?
                WHERE organization_id = ? AND request_id = ?
                """, status, durationMs, organization, requestId);
    }
}
