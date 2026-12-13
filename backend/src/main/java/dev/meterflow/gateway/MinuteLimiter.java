package dev.meterflow.gateway;

import java.util.List;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

@Component
class MinuteLimiter {
    // Redis supplies a shared clock across gateway replicas. One key per organization.
    private static final DefaultRedisScript<Long> TAKE = new DefaultRedisScript<>("""
            local now = tonumber(redis.call('TIME')[1])
            local minute = math.floor(now / 60)
            local reset = (minute + 1) * 60
            local bucket = redis.call('HMGET', KEYS[1], 'minute', 'used')
            local count = 0
            if tonumber(bucket[1]) == minute then count = tonumber(bucket[2]) end
            if count >= tonumber(ARGV[1]) then return reset - now end
            redis.call('HSET', KEYS[1], 'minute', minute, 'used', count + 1)
            redis.call('EXPIREAT', KEYS[1], reset)
            return 0
            """, Long.class);

    private final StringRedisTemplate redis;

    MinuteLimiter(StringRedisTemplate redis) {
        this.redis = redis;
    }

    long take(AdmissionStore.Credential key) {
        Long wait = redis.execute(TAKE, List.of("rate:{" + key.organization() + "}"),
                Integer.toString(key.perMinute()));
        if (wait == null) throw new IllegalStateException("Redis returned no admission decision");
        return wait;
    }
}
