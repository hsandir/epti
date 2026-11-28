# Domain: GLOBAL (G) - 7 Rules

### G-01: Type Safety
- Severity: HIGH
- When: Every typed source file change
- Verify: Zero unsafe casts, zero wildcard dynamic types, zero "any" escapes. Input validation schemas on all public boundaries.
- Failure patterns: Casting external responses without validation; catch blocks typed as the escape-hatch type; config objects typed as wildcard records.
- Alternatives: Typed interfaces, validation schemas, structured parser helpers.
- Related: SEC-03.

### G-02: DRY Violations
- Severity: MEDIUM
- When: Same interface, function, or constant appears in two or more files.
- Verify: Shared code extracted to a common module.
- Failure patterns: Duplicate type definitions; copy-pasted utility functions.

### G-03: Dead Code and Stale Flags
- Severity: LOW
- When: Any file change.
- Verify: No unused exports; no unreachable branches; no feature flags in permanent fully-on or fully-off state.

### G-04: Null Safety
- Severity: MEDIUM
- Verify: No optional-chaining gaps; no non-null assertions without justification.

### G-05: Hardcoded Values
- Severity: MEDIUM
- Verify: No magic numbers or placeholder strings. Use constants or configuration.

### G-06: Side Effects
- Severity: MEDIUM
- Verify: Functions do not mutate input parameters. No uncontrolled global state access.

### G-07: Canonical Enum References
- Severity: LOW
- Verify: Enums referenced through a canonical registry, not inline string literals.
