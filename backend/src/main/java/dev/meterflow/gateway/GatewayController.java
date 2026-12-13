package dev.meterflow.gateway;

import dev.meterflow.ApiError;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class GatewayController {
    private static final Logger log = LoggerFactory.getLogger(GatewayController.class);
    private final AdmissionStore store;
    private final MinuteLimiter limiter;
    private final QuoteClient upstream;

    GatewayController(AdmissionStore store, MinuteLimiter limiter, QuoteClient upstream) {
        this.store = store;
        this.limiter = limiter;
        this.upstream = upstream;
    }

    @GetMapping("/gateway/v1/quote")
    QuoteClient.Quote quote(HttpServletRequest request, HttpServletResponse response) {
        if (!"GET".equals(request.getMethod())) {
            throw new ApiError(405, "METHOD_NOT_ALLOWED", "Use GET for quote requests.");
        }
        long start = System.nanoTime();
        UUID requestId = (UUID) request.getAttribute("requestId");
        var headers = request.getHeaders("X-API-Key");
        if (!headers.hasMoreElements()) throw AdmissionStore.invalidKey();
        String secret = headers.nextElement();
        if (headers.hasMoreElements() || secret.isBlank() || secret.contains(",")) {
            throw AdmissionStore.invalidKey();
        }

        AdmissionStore.Credential key;
        try {
            key = store.resolve(secret.getBytes(StandardCharsets.UTF_8));
            long minuteWait = limiter.take(key);
            if (minuteWait > 0) {
                response.setHeader("Retry-After", Long.toString(minuteWait));
                throw new ApiError(429, "RATE_LIMITED", "Minute limit reached.");
            }
            long monthWait = store.admit(key, requestId);
            if (monthWait > 0) {
                response.setHeader("Retry-After", Long.toString(monthWait));
                throw new ApiError(429, "MONTHLY_QUOTA_EXCEEDED", "Monthly quota reached.");
            }
        } catch (ApiError e) {
            throw e;
        } catch (RuntimeException e) {
            log.error("Admission failed for {} ({})", requestId, e.getClass().getSimpleName());
            throw new ApiError(503, "DEPENDENCY_UNAVAILABLE", "Gateway admission unavailable.");
        }

        int status = 500;
        try {
            var result = upstream.fetch(requestId);
            status = 200;
            return result;
        } catch (ApiError e) {
            status = e.status();
            throw e;
        } finally {
            int duration = (int) TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
            try {
                store.complete(key.organization(), requestId, status, duration);
            } catch (RuntimeException e) {
                log.warn("Could not record outcome for {} ({})", requestId, e.getClass().getSimpleName());
            }
        }
    }
}
