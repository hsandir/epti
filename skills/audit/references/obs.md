# Domain: OBS - 4 Rules

### OBS-01: Structured Logging
- Severity: HIGH
- Verify: Structured logger abstraction used. No raw console output in production code.

### OBS-02: Correlation Identifier
- Severity: MEDIUM
- Verify: Request-level trace identifier available in logs.

### OBS-03: Error Logging
- Severity: HIGH
- Verify: Every catch block records a structured error with context. No silent catch.

### OBS-04: Telemetry Coverage Mandate
- Severity: HIGH (promoted to CRITICAL when missing telemetry is required by compliance).
- When: Every new route handler, every new external dependency call, every new background job handler, every new error path.
- Rule: Every user-facing mutation emits a structured telemetry event capturing actor, tenant, operation, and outcome. Every external dependency call emits timing and error metrics. Silent success or silent failure is forbidden on any of these paths.
- Verify:
  - Every mutation handler emits at least one telemetry event with actor + tenant + operation + outcome.
  - Every external call is wrapped with timing and error metrics.
  - Every background job handler writes to a central run log.
  - Every error path emits a structured log event reaching the monitoring sink.
  - Compliance-relevant operations emit dedicated audit events.
- Failure patterns:
  - Mutation handlers persisting state without audit or telemetry emission.
  - External calls wrapped in exception handlers without timing or error metrics.
  - Background job handlers not writing to a central run log.
  - Error paths using console output instead of the structured telemetry sink.
  - Compliance-relevant operations lacking dedicated audit emission.
- Remediation: add audit emission at the handler layer; wrap external calls with timing and error metrics; route every error path through the structured logger.
