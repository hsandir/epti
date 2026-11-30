# Domain: TEST - 9 Rules

### TEST-01: Critical-Path Coverage
- Severity: HIGH
- Verify: Auth, permission, and payment code changes have accompanying tests.

### TEST-02: Route Handler Test
- Severity: HIGH
- When: New or modified route handler.
- Verify:
  - Unit test: input validation schema.
  - Integration test against a real database: happy path, not-found, tenant isolation.
  - Negative case: unauthorized access returns the expected unauthorized status.
- Failure patterns: Route deployed with only contract-shape tests, no real database verification.

### TEST-03: Security Test
- Severity: HIGH
- Verify: Auth bypass and tenant isolation have negative test cases.

### TEST-04: Integration Test Required
- Severity: HIGH
- When: Any database operation, repository method, or multi-step workflow changed.
- Verify: An integration test runs against a real test database. Test records are isolated and use identifiers valid for the schema. Apply project fixture conventions where specified.
- Failure patterns: Only a mock-based test exists for code that touches the database. Fixture identifiers violate the schema or collide with other tests.

### TEST-05: External API Mock Guard
- Severity: HIGH
- When: Code calls an external API.
- Verify: A mock handler exists for the external endpoint. Integration tests block unmocked outbound calls.
- Failure patterns: Test passes locally but issues real outbound calls.

### TEST-06: Background Job Handler Test
- Severity: HIGH
- When: New or modified cron or background job handler.
- Verify: Test covers the auth guard, the lock acquire / release, tenant scope filter, basic processing flow, and error-to-status tracking.

### TEST-07: Concurrency Safety Test
- Severity: MEDIUM
- When: Code has an atomic database operation, distributed lock, or shared resource.
- Verify: Test uses parallel invocations to trigger a race. Assertion verifies exactly one winner.
- Failure patterns: Quota bypass via concurrent uploads; double-processing via duplicate job delivery; lost update via concurrent grants.

### TEST-08: Test Database Safety Guard
- Severity: CRITICAL
- When: Any integration or end-to-end test added or modified.
- Verify: Test bootstrap asserts the database connection string targets a test database. No test file creates its own client with a hardcoded production URL.
- Failure patterns: Developer runs tests without the test environment loaded; mutations hit the production database.

### TEST-09: Test Order Independence
- Severity: MEDIUM (promoted to HIGH when the test is cited as evidence for a review gate, a compliance proof, or a phase-closure verification).
- When: Every new or modified test whose assertions read state that sibling tests could have produced - shared database rows, shared module state, shared filesystem artifacts, or shared external fixtures.
- Rule: Every test arranges every precondition it asserts and passes when executed in isolation. A test must not depend on state persisted by an earlier test in the same suite. Fixtures created in shared suite-level setup are legitimate; state created inside sibling test bodies is not.
- Verify:
  - Each test passes when run in isolation with the runner's single-test filter.
  - No assertion counts or reads state attributable only to sibling test bodies.
  - Reordering or removing sibling tests does not change any test's outcome.
  - Assertions hold under any execution history: a test whose arrangement may find its state already present asserts the resulting final state, not which creation path produced it.
- Failure patterns:
  - A test asserting a quantity of records where some were persisted by an earlier test in the same file.
  - A suite that is green as a whole while an isolated single-test run of a member fails.
  - A focused debugging run failing on a test that passes in the full suite.
  - Cleanup performed only at suite boundaries, letting later tests silently consume earlier tests' residue as fixtures.
- Remediation: give each test its own arrange phase. Where the system under test provides an idempotency or uniqueness guarantee, idempotent re-arrangement is preferred - re-creating already-present state is a harmless no-op; otherwise use unique fixture identifiers or per-test cleanup. Rewrite any assertion that encodes one particular execution history so that it holds under every order.
- Related: TEST-04, TEST-08.
