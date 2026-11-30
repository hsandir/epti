# Domain: E2E - End-to-End Delivery of a User-Visible Flow - 4 Rules

These rules check the evidence behind a claim that a user may try a flow. The gate that produces the evidence is `/epti:e2e`; this domain audits what it left behind.

### E2E-01: Journey Catalog Exists and Is Current
- Severity: HIGH
- When: A user-visible flow changed across more than one app, service, or environment; a failure in a flow was reported; or the flow was called ready to try.
- Rule: The project holds `.epti/journeys/<flow>.md`, or the response supplies the catalog under a no-write request. It lists every journey of the flow with its entry point, path, failure states, and the expected screen at each step, and it covers the current change.
- Verify:
  - The catalog exists for the flow, or the response contains it when the user prohibited file writes.
  - Every entry point, path, and failure state the change touches has a journey.
  - A reported failure is a journey of its own.
  - A journey removed since the last release has a stated reason.
- Failure patterns:
  - No catalog, or a catalog that predates the change and misses its paths.
  - Journeys without failure states or without expected screens.
- Remediation: run `/epti:e2e <flow>`; it creates or extends the catalog.

### E2E-02: Preconditions Probed on the Target
- Severity: HIGH
- When: As E2E-01.
- Rule: For each path, the data, settings, environment variable names, and deployed version it needs were checked read-only on the target environment, not assumed from another environment or from source code.
- Verify:
  - Each precondition names the environment where it was read and the result.
  - Environment variables are named, never printed with their values.
  - A precondition that could not be read is reported as `inconclusive`, not as met.
- Failure patterns:
  - The deployed version on the target was not checked.
  - A setting or record the path needs was assumed present.
  - A probe that wrote to the target.
- Remediation: probe the missing preconditions read-only on the target, or report them as `inconclusive`.

### E2E-03: Links and Redirects Mapped
- Severity: MEDIUM
- When: As E2E-01.
- Rule: Every link and redirect in the flow is listed with where it must go and where it goes on the target.
- Verify:
  - Each link and redirect of each journey appears in the map.
  - Each one has an expected and an observed target, and they match.
- Failure patterns:
  - A redirect between apps or environments that was never followed.
  - A link checked in one environment and assumed in another.
- Remediation: complete the link map on the target and fail the journeys whose links go elsewhere.

### E2E-04: Live Walk and the Ready Claim
- Severity: HIGH
- When: As E2E-01.
- Rule: Each journey has browser or automated end-to-end evidence for the target build, environment, redirects and user-visible result. A verified prior run requires the project reuse policy and a citation. Only executed_pass or a qualified reused_pass for every row supports "ready".
- Verify:
  - The decision table has one row per journey, each with one disposition label.
  - A walk with no matching evidence is `not_run`, never a pass.
  - Writes use only an authorized isolated target with disposable test data and verified cleanup. Production remains read-only.
  - Passing unit or build checks are not offered in place of the live walk.
  - No row is `executed_fail`, `inconclusive`, or `not_run` where the report says ready.
- Failure patterns:
  - "Ready, please try" with no live walk.
  - A decision table that omits a journey of the catalog.
- Remediation: walk the open journeys, or answer "not ready" and name what remains.
