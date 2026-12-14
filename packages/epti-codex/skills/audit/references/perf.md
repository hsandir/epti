# Domain: PERF - 4 Rules

### PERF-01: Algorithmic and Memory Efficiency
- Severity: HIGH
- Verify: No nested loops over large datasets. No unnecessary deep copies.

### PERF-02: Cache Invalidation
- Severity: HIGH
- Verify: After a mutation, server-side cache and client-side revalidation are both invalidated.

### PERF-03: Polling Interval
- Severity: MEDIUM
- Verify: Polling frequency meets the project's freshness and load budgets. Verify the expected request rate under normal and peak use. When the budget is missing, record the gap.

### PERF-04: Cache Lifecycle Discipline
- Severity: HIGH
- When: Any cache read or write; any persisted write that has cached derivatives.
- Rule: Every cache read has an explicit time-to-live. Every write to persisted state that is also cached triggers explicit invalidation of related cache keys. Cache keys include the tenant scope. Behavior on cache miss is explicit - read from the source of truth or fail the request with a documented error.
- Verify:
  - Every cache read site declares a TTL.
  - Every write to a cached entity triggers corresponding invalidation.
  - Every cache key composition includes a tenant scope.
  - Every cache-miss path has a documented fallback.
- Failure patterns:
  - Cache reads without an explicit TTL.
  - Writes without corresponding cache invalidation.
  - Cache keys lacking tenant scope.
  - Cache-miss handlers returning empty data silently.
- Remediation: declare TTL on every cache read; pair every write with explicit invalidation; include tenant identifier in every cache key; define and document cache-miss behavior per read site.
