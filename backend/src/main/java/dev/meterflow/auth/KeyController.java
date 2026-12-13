package dev.meterflow.auth;

import dev.meterflow.ApiError;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/keys")
class KeyController {
    private final JdbcTemplate db;
    private final SecureRandom random = new SecureRandom();

    KeyController(JdbcTemplate db) {
        this.db = db;
    }

    record Create(String name) {}
    record Issued(UUID id, String name, String prefix, Instant createdAt, String secret) {}
    record Metadata(UUID id, String name, String prefix, Instant createdAt, Instant revokedAt) {}
    record Keys(List<Metadata> items) {}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Issued create(@AuthenticationPrincipal Jwt jwt, @RequestBody Create input) throws NoSuchAlgorithmException {
        if (input.name() == null || input.name().isBlank() || input.name().length() > 80) {
            throw new ApiError(400, "INVALID_INPUT", "Provide a key name up to 80 characters.");
        }
        UUID org = UUID.fromString(jwt.getSubject());
        // Lock before counting so concurrent issuers observe the previous committed insert.
        int limit = db.queryForObject("""
                SELECT p.key_limit FROM organization o JOIN plan p ON p.code = o.plan_code
                WHERE o.id = ? FOR UPDATE OF o
                """, Integer.class, org);
        int active = db.queryForObject("""
                SELECT count(*) FROM api_key WHERE organization_id = ? AND revoked_at IS NULL
                """, Integer.class, org);
        if (active >= limit) {
            throw new ApiError(409, "KEY_LIMIT_REACHED", "Revoke an active key before creating another.");
        }
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String secret = "mf_" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8));
        String label = input.name().strip();
        String prefix = secret.substring(0, 11);
        UUID id = UUID.randomUUID();
        Instant created = db.queryForObject("""
                INSERT INTO api_key(id,organization_id,label,prefix,digest) VALUES (?,?,?,?,?)
                RETURNING created_at
                """, (rs, i) -> rs.getTimestamp(1).toInstant(), id, org, label, prefix, digest);
        return new Issued(id, label, prefix, created, secret);
    }

    @GetMapping
    public Keys list(@AuthenticationPrincipal Jwt jwt) {
        return new Keys(db.query("""
                SELECT id,label,prefix,created_at,revoked_at FROM api_key
                WHERE organization_id = ? ORDER BY created_at DESC, id DESC
                """, (rs, i) -> {
            OffsetDateTime revoked = rs.getObject("revoked_at", OffsetDateTime.class);
            return new Metadata(rs.getObject("id", UUID.class), rs.getString("label"),
                    rs.getString("prefix"), rs.getTimestamp("created_at").toInstant(),
                    revoked == null ? null : revoked.toInstant());
        }, UUID.fromString(jwt.getSubject())));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@AuthenticationPrincipal Jwt jwt, @PathVariable("id") UUID id) {
        int updated = db.update("""
                UPDATE api_key SET revoked_at = COALESCE(revoked_at, now())
                WHERE organization_id = ? AND id = ?
                """, UUID.fromString(jwt.getSubject()), id);
        if (updated == 0) {
            throw new ApiError(404, "KEY_NOT_FOUND", "Key not found.");
        }
    }
}
