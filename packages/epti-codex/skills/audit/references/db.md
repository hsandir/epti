# Domain: DB - 4 Rules

### DB-01: Primary Key Contract
- Severity: HIGH
- Verify: Primary keys preserve uniqueness and match the identity type and generation strategy used by the schema and its callers. Enforce UUIDs when the project requires them.

### DB-02: Rollback Plan
- Severity: MEDIUM
- Verify: Every migration has corresponding rollback steps documented.

### DB-03: Backward-Compatible Migration
- Severity: HIGH
- Verify: Breaking schema changes use a staged migration (add -> migrate -> remove).

### DB-04: Expand-Contract Migration Discipline
- Severity: CRITICAL
- When: Every migration that drops, renames, narrows, or constrains existing schema elements.
- Rule: Schema migrations are backward compatible through at least one full deployment cycle. Destructive changes are split into an expand phase (additive), a transition phase (dual-read or dual-write with a defined completion criterion), and a contract phase (enforcement or removal). Each phase is independently deployable and independently reversible within its deploy window.
- Verify:
  - Every destructive migration is split into three deployable phases.
  - The expand phase is additive and backward compatible.
  - The transition phase has dual-read or dual-write behavior with a defined completion criterion.
  - The contract phase executes only after the transition phase is verified complete.
  - Each phase is independently reversible.
- Failure patterns:
  - Adding a non-nullable column without a default or backfill path in a single migration.
  - Dropping a column still referenced by code in the same deploy.
  - Narrowing a column type without a dual-read transition.
  - Dropping an index still used by active queries.
  - Changing an enum value set without a transition path for existing rows.
- Remediation: rewrite the migration as three independently deployable phases; ensure each phase is reversible within its deploy window; pair schema changes with code readiness checks; document the completion criterion for the transition phase.
