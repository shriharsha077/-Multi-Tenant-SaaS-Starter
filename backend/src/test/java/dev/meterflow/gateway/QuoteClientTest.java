package dev.meterflow.gateway;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import dev.meterflow.ApiError;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;

class QuoteClientTest {
    private HttpServer server;
    private QuoteClient client;
    private final AtomicInteger calls = new AtomicInteger();

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.start();
        client = new QuoteClient(URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/quote"),
                new ObjectMapper());
    }

    @AfterEach
    void stop() throws Exception {
        client.close();
        server.stop(0);
    }

    private void respond(int status, String body) {
        server.createContext("/quote", exchange -> {
            calls.incrementAndGet();
            try (exchange) {
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Location", "/quote");
                exchange.sendResponseHeaders(status, bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        });
    }

    @Test
    void returnsOnlyTheQuote() {
        respond(200, "{\"quote\":\"hello\",\"internal\":42}");
        assertEquals("hello", client.fetch(UUID.randomUUID()).quote());
    }

    @Test
    void rejectsInvalidResponse() {
        respond(200, "{}");
        assertEquals(502, assertThrows(ApiError.class, () -> client.fetch(UUID.randomUUID())).status());
    }

    @Test
    void refusesRedirects() {
        respond(302, "redirect");
        assertEquals(502, assertThrows(ApiError.class, () -> client.fetch(UUID.randomUUID())).status());
        assertEquals(1, calls.get());
    }

    @Test
    void neverRetriesServiceFailures() {
        respond(503, "busy");
        assertEquals(502, assertThrows(ApiError.class, () -> client.fetch(UUID.randomUUID())).status());
        assertEquals(1, calls.get());
    }
}
