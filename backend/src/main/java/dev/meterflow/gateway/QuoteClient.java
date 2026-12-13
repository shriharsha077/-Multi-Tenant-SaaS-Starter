package dev.meterflow.gateway;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.meterflow.ApiError;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.net.URI;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.client5.http.impl.classic.HttpClients;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
class QuoteClient {
    record Quote(String quote) {}

    private final CloseableHttpClient http = HttpClients.custom()
            .disableAutomaticRetries().disableRedirectHandling().disableCookieManagement().build();
    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
    private final URI upstream;
    private final ObjectMapper json;

    QuoteClient(@Value("${meterflow.upstream}") URI upstream, ObjectMapper json) {
        this.upstream = upstream;
        this.json = json;
    }

    Quote fetch(UUID requestId) {
        var get = new HttpGet(upstream);
        get.setHeader("Accept", "application/json");
        get.setHeader("X-Request-Id", requestId.toString());
        var call = executor.submit(() -> http.execute(get, response -> {
            if (response.getCode() != 200 || response.getEntity() == null) {
                throw new IOException("Unexpected upstream response");
            }
            try (var stream = response.getEntity().getContent()) {
                byte[] body = stream.readNBytes(8193);
                if (body.length > 8192) throw new IOException("Quote response too large");
                var text = json.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                        .readTree(body).path("quote");
                if (!text.isTextual() || text.asText().isBlank()) throw new IOException("Missing quote");
                return new Quote(text.asText());
            }
        }));
        try {
            // Bound the entire exchange, including connection pool wait and slow response bodies.
            return call.get(2, TimeUnit.SECONDS);
        } catch (TimeoutException e) {
            throw new ApiError(504, "UPSTREAM_TIMEOUT", "Quote service timed out.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiError(502, "UPSTREAM_ERROR", "Quote request interrupted.");
        } catch (ExecutionException e) {
            throw new ApiError(502, "UPSTREAM_ERROR", "Quote service unavailable or invalid response.");
        } finally {
            if (!call.isDone()) {
                get.cancel();
                call.cancel(true);
            }
        }
    }

    @PreDestroy
    void close() throws IOException {
        executor.shutdownNow();
        http.close();
    }
}
