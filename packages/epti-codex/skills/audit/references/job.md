# Domain: JOB - 5 Rules

### JOB-01: Cron Authentication
- Severity: CRITICAL
- Verify: Every cron route uses an authenticated guard.

### JOB-02: Distributed Lock
- Severity: HIGH
- Verify: Concurrent execution of the same job is prevented by a distributed lock.

### JOB-03: Stuck-State Recovery
- Severity: HIGH
- Verify: In-progress items exceeding a threshold are automatically reset.

### JOB-04: Dead-Letter Queue Monitoring
- Severity: MEDIUM
- Verify: Dead-letter queue depth monitored; retry tracking active.

### JOB-05: Idempotency Requirement
- Severity: HIGH (promoted to CRITICAL when non-idempotent behavior affects billing, external cost, or persisted user data).
- When: Every new background job handler, every new webhook receiver, every mutation that can be retried.
- Rule: Every background job handler and webhook receiver is idempotent under retry. The same input processed more than once produces the same final state without duplicate side effects. Handlers use idempotency keys, conditional writes, or explicit deduplication checks.
- Verify:
  - Every job handler has an idempotency key, conditional write, or dedupe check.
  - External API calls inside job handlers are guarded against duplicate invocation.
  - Multi-step writes are wrapped in a transaction or carry compensation logic.
  - Notification emissions check for prior delivery of the same event.
- Failure patterns:
  - Handlers incrementing counters or emitting notifications without dedupe keys.
  - External calls made without idempotency guards.
  - Reliance on first-write-wins semantics without an explicit lock.
  - Multi-step writes without transaction or compensation logic.
- Remediation: introduce idempotency keys or conditional writes; track processed input identifiers; wrap multi-step operations in transactions or compensating actions.
