package dev.meterflow.auth;

import dev.meterflow.ApiError;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
class AuthController {
    private final JdbcTemplate db;
    private final BCryptPasswordEncoder passwords;
    private final JwtEncoder tokens;
    private final String dummyHash;

    AuthController(JdbcTemplate db, BCryptPasswordEncoder passwords, JwtEncoder tokens) {
        this.db = db;
        this.passwords = passwords;
        this.tokens = tokens;
        this.dummyHash = passwords.encode(UUID.randomUUID().toString());
    }

    record Register(String email, String password, String organizationName, String plan) {}
    record Login(String email, String password) {}
    record Session(String accessToken, int expiresIn, String organizationName) {}
    private record Account(UUID id, String name, String hash) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Session register(@RequestBody Register input) {
        String email = email(input.email());
        if (input.organizationName() == null || input.organizationName().isBlank()
                || input.organizationName().length() > 100 || input.plan() == null
                || !Set.of("FREE", "PRO", "ENTERPRISE").contains(input.plan())) {
            throw new ApiError(400, "INVALID_INPUT", "Supply an organization and a valid plan.");
        }
        if (!validPassword(input.password())) {
            throw new ApiError(400, "INVALID_INPUT", "Use at least 8 characters and at most 72 UTF-8 bytes.");
        }
        String hash = passwords.encode(input.password());
        UUID id = UUID.randomUUID();
        String name = input.organizationName().strip();
        db.update("INSERT INTO organization(id,name,plan_code) VALUES (?,?,?)", id, name, input.plan());
        try {
            db.update("INSERT INTO owner_account(organization_id,email,password_hash) VALUES (?,?,?)",
                    id, email, hash);
        } catch (DuplicateKeyException ex) {
            throw new ApiError(409, "EMAIL_IN_USE", "An account already uses this email.");
        }
        return session(id, name);
    }

    @PostMapping("/login")
    Session login(@RequestBody Login input) {
        String email = email(input.email());
        Account owner = db.query("""
                SELECT o.id, o.name, a.password_hash FROM owner_account a
                JOIN organization o ON o.id = a.organization_id WHERE a.email = ?
                """, (rs, i) -> new Account(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3)),
                email).stream().findFirst().orElse(null);
        if (!validPassword(input.password())
                || !passwords.matches(input.password(), owner == null ? dummyHash : owner.hash())
                || owner == null) {
            throw new ApiError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
        }
        return session(owner.id(), owner.name());
    }

    private static boolean validPassword(String password) {
        return password != null && !password.isBlank() && password.length() >= 8
                && password.getBytes(StandardCharsets.UTF_8).length <= 72;
    }

    private static String email(String input) {
        String normalized = input == null ? "" : input.strip().toLowerCase(Locale.ROOT);
        if (normalized.length() > 254 || !normalized.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) {
            throw new ApiError(400, "INVALID_INPUT", "Supply a valid email.");
        }
        return normalized;
    }

    private Session session(UUID id, String name) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer(SecurityConfig.ISSUER)
                .subject(id.toString()).audience(List.of(SecurityConfig.AUDIENCE))
                .issuedAt(now).expiresAt(now.plusSeconds(900)).build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        String token = tokens.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        return new Session(token, 900, name);
    }
}
