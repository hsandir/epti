# Domain: DATA - 8 Rules

### DATA-01: N+1 Query Detection
- Severity: HIGH
- Verify: No database query inside a loop. Use eager loading or a batch query.

### DATA-02: Batch Consolidation
- Severity: MEDIUM
- Verify: Sequential same-table queries combined into a single query.
- Also check: Independent sequential queries in the same function should be parallelized. Even queries against different tables can be parallelized when no data dependency exists between them.

### DATA-03: Tenant Isolation (Base)
- Severity: CRITICAL
- Verify: Tenant-scoped queries use an explicit tenant filter or tenant-context helper.
- Related: SEC-02.

### DATA-04: Temporal Correctness
- Severity: HIGH
- When: Any code that reads, writes, compares, or formats a date or time value.
- Rule: Persistence-layer timestamps stored in UTC. User-facing displays apply the user's selected or inferred timezone. Naive date construction in server code without explicit timezone awareness is forbidden. Duration arithmetic uses a recognized temporal library or explicit ISO-8601 conventions.
- Verify:
  - Persistence writes use UTC values only.
  - User-facing formatting applies a timezone at render time.
  - Server code constructs dates with explicit timezone awareness.
  - Duration arithmetic uses an explicit library or canonical conventions.
- Failure patterns:
  - Timestamps stored without explicit UTC conversion.
  - User-facing date display without timezone handling.
  - Duration calculations assuming a server timezone.
  - Mixed storage formats within the same entity.
- Remediation: store UTC uniformly; convert at display time; use an explicit temporal library for duration arithmetic.

### DATA-05: Soft Delete Filter
- Severity: HIGH
- Verify: Active-record queries include a deleted-at null filter.

### DATA-06: Raw SQL Safety
- Severity: HIGH
- Verify: Raw SQL uses parameterized queries, not string interpolation.

### DATA-07: Tenant Isolation Strictness
- Severity: CRITICAL
- When: Any repository method, cache read or write, pub/sub channel, audit emission, or telemetry event touching multi-tenant data.
- Rule: Every multi-tenant data access is scoped by tenant identifier at every layer. Repository signatures include a tenant context. Cache keys include the tenant identifier. Pub/sub channels are tenant-scoped. Audit entries carry the tenant identifier. Queries without a tenant filter are forbidden unless explicitly marked cross-tenant with documented justification.
- Verify:
  - Every repository method signature includes a tenant context parameter.
  - Every cache key composition includes the tenant identifier.
  - Every pub/sub channel name includes a tenant scope or is documented as cross-tenant.
  - Every audit emission includes the tenant identifier.
  - Every telemetry dimension includes the tenant identifier where applicable.
- Failure patterns:
  - Repository methods accepting an entity identifier but no tenant context.
  - Cache keys constructed without tenant scope.
  - Repositories returning identical data regardless of tenant context.
  - Pub/sub channels missing tenant scope without cross-tenant justification.
  - Audit entries missing tenant identifier fields.
- Remediation: add tenant context to every data-access signature; include tenant identifier in cache key composition; namespace pub/sub channels by tenant; ensure audit entries include the tenant identifier; document any intentional cross-tenant channel with explicit justification.

### DATA-08: Schema-Code Consistency
- Severity: HIGH (promoted to CRITICAL when drift causes silent data loss, authorization bypass, or incorrect compliance state).
- When: Any schema change, any new component or DTO touching persisted values, any rename refactor.
- Rule: Persistence field names, enum values, default values, and type shapes remain synchronized across every layer that produces or consumes them. The persistence layer is the canonical source of truth unless a mapper is explicitly declared.
- Verify:
  - Every reference to a persisted field uses the canonical name or goes through an explicit mapper.
  - Every enum defined at the persistence layer has all values represented in the code enum (and vice versa).
  - Every schema change updates type definitions, DTOs, validation schemas, and component props in the same change set.
  - Every mapper between persisted and in-memory representations is explicit, reviewed, and has test coverage.
- Failure patterns:
  - Component or form field names not matching the corresponding persistence field name.
  - Request or response DTO field names diverging from persisted field names without an explicit mapper.
  - Enum values in code that do not match values stored in persistence.
  - Persistence fields added to the schema but never referenced in code.
  - Code references to persistence fields that have been removed from the schema.
- Remediation: align names to the canonical source; add a mapping layer only when rename is intentional and documented; update consumers in the same change set as the schema change.
