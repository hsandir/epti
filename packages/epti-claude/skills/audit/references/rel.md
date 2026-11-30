# Domain: REL - 3 Rules

### REL-01: Graceful Degradation
- Severity: HIGH
- Verify: When an external dependency is down, fallback behavior is taken, not a crash.

### REL-02: Circuit Breaker
- Severity: HIGH
- Verify: Persistent external API failure triggers stopping further calls and returning cached data or an error.

### REL-03: Timeout
- Severity: MEDIUM
- Verify: External API calls have an explicit timeout configured.
