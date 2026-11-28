# Domain: COMP - 6 Rules

### COMP-01: Audit Trail
- Severity: CRITICAL
- Verify: Mutation handlers record a structured audit entry with actor, resource, action, timestamp, and outcome.

### COMP-02: PII Control
- Severity: HIGH
- Verify: Response mappers filter personally identifiable fields based on the viewer's context.

### COMP-03: Consent Check
- Severity: HIGH
- Verify: AI processing and data sharing verify consent status first.

### COMP-04: Encryption at Rest
- Severity: HIGH
- Verify: Personally identifiable data encrypted. Key rotation plan documented.

### COMP-05: Legal Hold Check
- Severity: HIGH
- Verify: Delete and modify operations check for active legal holds first.

### COMP-06: Deletion Lifecycle Governance
- Severity: CRITICAL
- When: Any code path that deletes, purges, expires, or destroys stored records or their blobs; any scheduled cleanup job; any user-facing delete affordance; any retention or erasure change.
- Rule: User- and feature-level deletes are soft deletes that set the entity's canonical trash marker and remain restorable. Destructive (hard) deletion executes only inside the sanctioned lifecycle executors - the retention applier acting on an expired, policy-driven decision, and the supervised erasure pipeline - and only after minimum-retention and legal-hold checks re-run at execution time. Early destruction requires an authorized administrator's typed free-text directive persisted as approval evidence alongside actor, target, and policy snapshot. Scheduled cleanup jobs derive their windows from the governing retention-policy source, never from constants.
- Verify:
  - No direct destructive database or blob write on lifecycle-covered entities outside the sanctioned executors.
  - Every user-facing delete sets the canonical soft-delete marker; UI copy never promises immediate permanent deletion outside the governed path.
  - Terminal actions consult minimum-retention floors and legal holds at execution time, not only at decision time.
  - Early-purge paths persist the operator's typed directive with actor, target, and policy snapshot, and emit the durable audit event.
  - Retention decisions are never logged as executed without the corresponding action having been applied.
- Failure patterns:
  - A handler or job issues a hard delete directly.
  - A cleanup job with hardcoded retention windows running beside the policy system.
  - A delete affordance in the UI that bypasses the lifecycle.
  - A decision engine that logs "executed" while no applier mutates the entity.
- Related: COMP-01 (audit trail), COMP-05 (legal hold), QUAL-06 (deletion research mandate).
