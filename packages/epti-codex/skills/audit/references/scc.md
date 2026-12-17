# Domain: SCC - Spec-to-Code Coverage - 14 Rules

Philosophy: other domains ask whether the written code is correct. SCC asks whether the code that should exist is actually written, and whether it is reachable without traps. SCC runs on every code file change.

Scope anti-pattern: "It was out of scope" is not a valid disposition when the missing feature is actually in the spec. Scope can be a subset of spec; scope can never override spec.

### SCC-01: Type Implementation Verification
- Severity: CRITICAL
- When: New type, interface, or enum defined, or existing type modified.
- Verify:
  - A function returns this type.
  - Code creates an object fulfilling this interface.
  - "Ghost type" - defined only, unreachable from any code path -> FAIL.
- Failure patterns:
  - DTO interface defined, no route returns it.
  - Domain model defined, no factory creates it.
  - Re-export only - exists in the type registry, no runtime usage.

### SCC-02: Enum Value Coverage
- Severity: HIGH
- When: Union or enum definition, or sites where values are processed.
- Verify:
  - Every literal or enum value is used in at least one code path.
  - Branches have a handler for every value; the default branch alone is insufficient.
  - Silently rejected or downgraded values are explicitly documented and reasoned.
- Failure patterns:
  - An enum with N values but only N-1 handled.
  - A value selectable in UI but silently downgraded in code.
- Resolution: apply QUAL-04 to an unhandled value. Trace its intended contract, wire the producer and consumer, and test the missing case. A removal proposal also requires QUAL-06. Deprecation requires a fully shipped and wired replacement, a reason and a tracked removal criterion.

### SCC-03: Spec-to-Code Traceability
- Severity: CRITICAL
- When: Before writing code and during code review.
- Verify:
  - A code path exists for every normative requirement ("MUST", "SHALL") in spec documents.
  - A handler exists for every endpoint defined in spec.
  - Traceability exists from spec sections to code (commit message, file header, test name).
- Failure patterns:
  - Spec says the system must detect X; no detection logic in code.
  - Spec lists protocol steps; code implements only the first several.

### SCC-04: Wireframe-to-Component Coverage
- Severity: HIGH
- When: Design document created or component modified.
- Verify:
  - A component file exists for every wireframe section.
  - A handler exists for every button and link; no-op handlers count as failure.
  - A render path exists for every visible state.
  - Interactive elements are not stuck in a dummy or disabled state.
- Failure patterns:
  - Wireframe shows a section; file does not exist.
  - Design shows a populated data table; code uses an empty placeholder.

### SCC-05: Open Questions Closure Gate
- Severity: CRITICAL
- When: Before writing implementation code.
- Verify:
  - Every open question or "to be decided" in the spec has a documented resolution.
  - If the spec has a "do not implement until X is closed" sequencing rule, it is enforced.
  - Questions marked closed are actually implemented.
- Failure patterns:
  - Open questions section has unresolved items; implementation code exists anyway.
  - Spec gate rule explicit but skipped.

### SCC-06: Mock / Fixture Detection
- Severity: HIGH
- When: Every code file change.
- Verify:
  - No hardcoded mock URL patterns (local, placeholder, example, mock, test).
  - No fixture or seed arrays used in production.
  - No deterministic formulas dressed up as calculated values.
  - Hardcoded arrays replaced by database queries where applicable.
  - Test-only code does not leak into production paths.
- Failure patterns:
  - A fixture array used in production.
  - A deterministic formula returned as a real metric.
  - A mock URL in a production response.

### SCC-07: Disabled Feature Tracking
- Severity: MEDIUM
- When: A disabled UI element or placeholder code is added.
- Verify:
  - A disabled attribute with "coming soon" / "not available" text has a linked tracking reference.
  - Placeholder comments (to do, fix me) include a tracking reference.
  - "Not implemented" throws have tracking.
  - Empty function bodies have a documented reason.
  - Placeholder return values have tracking.
- Failure patterns:
  - Disabled button with "coming soon" tooltip and no tracking reference.
  - "To do: implement properly" comment with no tracking link.

### SCC-08: Audit Event Coverage
- Severity: HIGH
- When: Audit schema, telemetry type, or analytics event union defined.
- Verify:
  - A code path emits every event type defined in the schema.
  - If the spec names when an event should fire, that event is emitted from that code path.
- Failure patterns:
  - Audit types define an event; no code triggers it.
  - Schema has a violation event; code only emits the compliance event.

### SCC-09: Field Population Verification
- Severity: MEDIUM
- When: Interface field defined or a value-producing code path changed.
- Verify:
  - A code path returns a non-null, non-default value for the field.
  - If the value looks calculated but is actually a deterministic formula, SCC-06 applies.
- Failure patterns:
  - A progress field always zero or one hundred.
  - A score field always null.
  - A URL field always a mock URL.

### SCC-10: DTO Round-Trip Verification
- Severity: MEDIUM
- When: A DTO type is created.
- Verify:
  - For request DTOs: an endpoint accepts this DTO.
  - For response DTOs: an endpoint returns this DTO.
  - On the frontend: a hook or component uses this DTO.
- Failure patterns:
  - Request DTO type defined; no route accepts it.
  - Response DTO defined; no endpoint returns it.
  - Type-only export; no runtime consumer.

### SCC-11: Canonical Implementation Uniqueness
- Severity: HIGH (promoted to CRITICAL when the non-canonical path carries security, privacy, or compliance impact).
- When: Any code change touching a feature that has or may have parallel implementations.
- Rule: For each feature with a defined canonical implementation, exactly one materially implemented code path is reachable from production entry points. Parallel stub, legacy, shadow, or placeholder implementations of the same feature must not remain reachable once a canonical path exists. Consumers must target the canonical path; non-canonical alternatives must be delegated, feature-gated, or retired.
- Verify:
  - For each route, repository, service, or type, search all definitions. Flag any case where two or more code paths implement the same operation and one is a stub while another is canonical.
  - For each handler that returns a success response without persisting state, verify it is not duplicating a canonical handler elsewhere.
  - For each repository, verify no in-memory, fixture, or mock variant is still exported and consumed by production code.
  - For each type or schema definition, verify no duplicate exists without a single source of truth.
  - For each frontend consumer, verify it targets the canonical path when one exists.
- Failure patterns:
  - Two or more handlers implementing the same operation where one is canonical and another is a stub.
  - Commented-out persistence in a handler that returns success responses.
  - A canonical repository coexisting with an in-memory, fixture, or mock repository consumed by production code.
  - Duplicate type or schema definitions for the same entity without a single canonical source.
  - Consumers reaching a non-canonical path while a canonical path exists.
  - Parallel component hierarchies where one is canonical and another is a deprecated remnant.
- Remediation priority:
  1. Delegate - non-canonical handler becomes a proxy to the canonical implementation. Must carry a documented removal criterion per the delegation time-box clause.
  2. Feature-gate - non-canonical handler returns an explicit structured error with a migration pointer.
  3. Remove - physical deletion only with explicit approval and documented justification.
- Cross-review requirement: when running SCC on any file, also search for parallel implementations in sibling directories, ancestor directories, alternate URL hierarchies, and packages that may have absorbed the canonical form.
- Exception: multiple implementations are permitted when each targets a different deployment environment, tenant tier, or feature flag state, and the selection logic is explicit and documented.

### SCC-11.1: Reverse Traceability - Orphan Export Detection
- Severity: HIGH (promoted to CRITICAL when the orphan is in an auth, authorization, audit, or compliance code path).
- When: Every commit that adds, renames, or moves a top-level export declaration. Hard-gated in the merge pipeline before any change touching an orphan-prone file pattern is allowed to merge. Run on the full codebase at every phase closeout.
- Rule: Every top-level named export in production source has at least one production-code importer. Tests, generated code, public API barrels, framework-mounted convention files, and intentionally-orphan public API surfaces (marked with an explicit allow-orphan annotation) are exempt. A production-code importer means an actual import statement, templating usage, function call, type annotation, extends or implements clause, or property access in a non-comment, non-string source position.
- Verify:
  - Run the orphan-detection tool before opening a change that adds new exports. The merge pipeline runs the same check in strict mode.
  - For every flagged orphan, choose one of three remediations: wire the export to a real importer (preferred); delete the export with explicit approval and documented justification; mark with an explicit allow-orphan annotation when the export is a genuine public API surface.
  - For every legacy orphan, file a tracked remediation entry until wired or removed. No silent acceptance.
- Failure patterns:
  - A new component file added with no parent mounting it.
  - A stub class exported from a utility file with a comment saying the real integration is disabled while every caller silently drops events.
  - A duplicate type hierarchy with deprecation markers still imported by one closed-loop wrapper.
  - A new logger or error namespace created without verifying any caller.
  - A method promoted as canonical in documentation whose body only writes to the console and writes nothing to the intended sink.
  - A repository, service, hook, handler, or factory exported but not imported by any consumer.
  - A type alias or interface exported but not referenced elsewhere.
- Remediation priority:
  1. Wire - find the parent that should consume the export and add the import.
  2. Delete - physically remove the orphan export with explicit approval.
  3. Allowlist - add an explicit allow-orphan annotation with a specific reason.
- Cross-review requirement: reviewers verify the orphan check has been run and any new orphans are remediated before approving a change. The check output appears in the review description or in the merge-pipeline logs.
- Exception: files with an allow-orphan annotation are skipped. Re-export-only files are skipped automatically. Framework-mounted files at convention paths are skipped automatically.

### SCC-11.2: Field-Loss Detection - Mapper Completeness
- Severity: HIGH (promoted to CRITICAL when dropped fields carry auth, authorization, audit, compliance, PII classification, consent, encryption, or retention semantics).
- When: Every commit that adds or modifies a function whose body constructs an output object from a partial input, and whose return type is a different interface with overlapping field semantics. Specifically: factory helpers, mapper / bridge / adapter / serializer / hydrator functions, and form-submit handlers that re-shape state into a request body.
- Rule: When a function accepts an input representing a DTO and returns a value of a related DTO, and a conceptual mapping between the two is known, every source field with a conceptual equivalent in the target is explicitly present in the mapper body - as a forwarded assignment, a transformed assignment, or a deliberate omission annotated inline with an explicit drop annotation referencing a tracking entry. Silent omission is forbidden. The mapper is structurally exhaustive with respect to the overlapping fields.
- Verify:
  - For every mapper, list the full set of source fields and target fields. Compute the intersection using case-normalized conceptual matching.
  - For every field in the intersection, verify the mapper body contains an explicit assignment targeting it.
  - For every field with no target equivalent, it is out of scope and needs no annotation.
  - For every intersection field not assigned, add an inline drop annotation with a specific reason and tracking reference, or fix the mapper.
  - For any output built from spread, verify subsequent assignments do not overwrite spread fields with stale defaults.
  - For mappers shadowing a sub-object, descend recursively.
- Failure patterns:
  - A mapper receives an N-field DTO and forwards fewer than N.
  - A helper iterates only over the first several fields of an interface because it was written before the interface grew.
  - A request-body builder spreads form state but then constructs a subset, dropping later-added fields.
  - A create method destructures only the fields it knew about at write time, silently dropping new fields.
  - A bridge using filter-reduce with a predicate that accidentally excludes legitimate fields.
  - An action creator accepting a partial payload but only copying some keys.
  - A form submit handler that forgets to forward nested settings.
  - A legacy mapper never revisited after the DTO grew.
  - A spread into a more-restrictive target type silently dropping non-overlapping fields.
  - A conditional mapper losing the field entirely when the condition is false.
- Remediation priority:
  1. Forward - add explicit assignments for every intersection field.
  2. Drop with annotation - add an inline drop annotation with a specific reason and tracking reference.
  3. Narrow the source type - make the mapper accept a narrower input so the type checker enforces the exclusion.
- Cross-review requirement: during code review, reviewers list source and target field sets side by side and confirm every overlap is accounted for. The review comment includes the count: "M of N forwarded" where N is the full overlap size.
- Exception: mappers whose source is a superset for polymorphic dispatch are permitted with an explicit polymorphic annotation. Mappers that target an append-only event log where only a known subset of fields is recorded are permitted provided the log schema is the authoritative filter and the exception is documented at the call site.

### SCC-12: No Deferral Mandate
- Severity: HIGH (promoted to CRITICAL when the deferred item is a release blocker, a security issue, a compliance issue, or a user-visible broken feature).
- When: Every audit finding, every review comment, every implementation pass.
- Rule: A finding surfaced by any audit or review is closed, formally held, or delegated to a named owner with a time-bound re-review checkpoint within the current program phase. "Defer to next phase" is not valid without an explicit tracked ticket, a named owner, and a deadline. Inline comments that defer work reference an active tracking entry.
- Verify:
  - Every "to do" style comment has a linked tracking reference.
  - Every disabled interactive element with future-availability text has an active tracking entry with an owner.
  - Every spec section describing unscheduled features has explicit hold language with a re-review date.
  - Every audit finding resolved with a "defer" disposition has a follow-up ticket reference and a re-review checkpoint.
  - Every temporary workaround or compatibility shim has an explicit removal criterion.
- Failure patterns:
  - Inline comments suggesting future work without linked tracking references.
  - Disabled interactive elements with future-availability text and no tracking.
  - Spec sections describing unscheduled features without hold language.
  - Findings silently reclassified from HIGH to MEDIUM without re-review.
  - Temporary workarounds without removal criteria or expiry.
  - Re-use of "out of scope" as a disposition when the feature is actually in the spec.
- Remediation: close the finding in phase, open an owned tracking ticket with a deadline, or formally hold with approval. Every deferral is traceable to a tracking system entry.
- Cross-review requirement: before accepting a finding as resolved or deferred, the reviewer confirms the finding either has no residual work (closed in phase) or has a tracked follow-up with an owner and a deadline.
