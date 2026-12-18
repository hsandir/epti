# Domain: QUAL - Implementation Quality - 6 Rules

### QUAL-01: Enterprise-Grade Implementation
- Severity: HIGH
- When: Every code change, every new file, every refactor.
- Verify:
  - No simplified or shortcut implementations where a canonical pattern exists.
  - No "good enough for now" code.
  - Full pattern compliance across data access, selectors, mappers, DTOs, cache invalidation.
  - Complete error handling with typed error classes.
  - All edge cases handled, not only the happy path.
  - Proper abstractions used - no inline logic in route handlers.
- Failure patterns:
  - Shortcut implementation where a canonical pattern exists.
  - Temporary solution left permanent.
  - Deferred work with no tracking.
  - Inline database calls in route handlers.
  - Missing cache invalidation on mutations.
  - Hard-coded values instead of constants or configuration.
  - Raw error throws instead of typed error classes.
  - Missing input validation.
  - Skipping tenant context where it should be used.
- Escalation: Any detected shortcut -> BLOCK, ask for the canonical approach.

### QUAL-02: No Deferred Complexity
- Severity: MEDIUM
- When: Every code change.
- Verify:
  - No new "to do" comment without a linked tracking reference.
  - No "hack" or "workaround" without justification and tracking reference.
  - No "fix me" added - fix it now or create a tracking entry.
  - No commented-out code (delete and rely on version history).
- Failure patterns: A "to do" for proper error handling; a "hack" comment claiming "works for now".

### QUAL-03: Read-Before-Act
- Severity: CRITICAL
- When: Every file edit - BLOCKING.
- Verify:
  - File was read before edit in the same change set.
  - Function signature verified before calling or modifying.
  - Import paths verified to exist before adding.
  - Return types checked before assigning to variables.
  - Callers checked before changing method signatures.
- Failure patterns:
  - Adding a type cast without reading the function's actual return type.
  - Changing a DTO property name without checking all callers.
  - Assuming a utility function exists without verification.
  - Editing a line without reading surrounding lines for context.
- Evidence: The change set shows a read of the file before the edit.

### QUAL-04: No Deletion - Complete Implementation Required
- Severity: CRITICAL
- Binding rule for all coverage findings: this is the mandatory remediation protocol for every gap discovered by any coverage rule (SCC domain) and by any other audit that surfaces incomplete code.
- When triggered:
  - Any coverage finding (ghost type, unused enum, spec requirement without a code path, missing wireframe component, unresolved open question, mock in production, disabled feature without tracking, audit event type never emitted, always-default field, DTO with no endpoint).
  - Any equivalent discovery outside the SCC domain (orphan module, phantom export, broken self-reference, stub pretending to work, test-only code duplicating production).
- Mandatory remediation protocol (all six steps required):
  1. Investigate intent: read the file header, comments, related ticket, commit history, associated test file, and barrel export to reconstruct the intended behavior.
  2. Document the spec: write down the intended behavior, input/output contract, integration points, and business value. If unclear, ask - never guess.
  3. Map integration points: identify every call site, every output flow, and every existing pipeline to integrate with.
  4. Implement full wiring: write production call sites, persistence, UI consumers, endpoints, and cache invalidation.
  5. Integration tests: add end-to-end tests that exercise the full flow. The test must fail before wiring and pass after.
  6. Update documentation: update the ticket, the top-level rules file if a pattern emerged, architecture docs if the integration point is architecturally significant, and the spec document if one exists.
- Hard prohibitions:
  - Deletion is forbidden without explicit written approval and documented justification.
  - Marking a feature deprecated is forbidden unless the replacement is already fully implemented and wired.
  - Moving unused code to an archive or deprecated folder is forbidden - this is disguised deletion.
  - "Simplify by removing" refactors are forbidden when the removal hides incomplete work.
  - Deleting test files because the code they test is unused is forbidden - tests encode original intent.
  - Marking enum values as unused and removing them is forbidden - implement producer and consumer instead.
- Failure patterns:
  - Deletion instead of wiring.
  - Removing values instead of implementing producers and consumers.
  - "Dead code cleanup" commit that removes features without spec review.
  - Moving orphan modules to archive folders without spec documentation.
  - "Simplify by removing" refactors that hide incomplete work.
  - Deleting test files because the code they test is unused.
  - Marking a feature deprecated without implementing the replacement first.
- Delegation time-box clause: delegation (one implementation proxying to another canonical implementation) is allowed as a transition pattern only. A delegated handler must carry a documented removal criterion and a time-bound re-review checkpoint. Permanent delegation is forbidden; once the canonical path is verified reachable and all consumers have migrated, the delegated proxy must either be retired through explicit approved removal or converted to a formal feature gate with a documented hold.
- Last-resort exception - experimental archival: if after investigation the feature is genuinely abandoned and archival is approved, the code is moved to an experiments folder with a full spec document explaining what the feature was intended to do, why it was abandoned, what alternative was chosen, and what would need to change for it to be revived. Archival is still not deletion - the code remains in the repository and in version history.
- Evidence required: no deletion occurred. The change set shows additions. Every coverage finding has a tracked completion record with all six steps documented.
- Escalation: any attempted deletion in response to a coverage finding -> BLOCK -> request a completion plan -> implement fully per the protocol -> only then mark the finding resolved.

### QUAL-05: Error Class Discipline
- Severity: HIGH (promoted to CRITICAL when untyped errors cause wrong response status, silent auth failure, or authorization leak).
- When: Every handler, every repository method, every service function, every catch block.
- Rule: Handlers, repository methods, and service layers raise errors using the shared error class hierarchy. Generic error throws without a typed class are forbidden in these layers. Empty exception handlers that swallow errors without re-raising or structured logging are forbidden. Handlers must not return a "not implemented" response for features that exist under a different code path.
- Verify:
  - No generic error throws in handler, repository, or service code.
  - Every catch block either re-raises a typed error or logs and handles explicitly.
  - Error messages returned to clients do not contain internal details or stack traces.
  - Error shapes are consistent across handlers within the same domain.
  - No "not implemented" responses remain for features that exist under a canonical path.
- Failure patterns:
  - Generic error throws in handlers, repositories, or services.
  - Exception handlers that catch and ignore without logging or re-raising.
  - Error messages leaking internal details or stack traces to client responses.
  - Inconsistent error shapes across handlers within the same domain.
  - "Not implemented" responses for features that have a canonical implementation elsewhere.
- Remediation: use the shared error hierarchy with status mapping; add structured logging to every handled exception; replace placeholder error responses with delegation or formal feature gating.

### QUAL-06: Deletion Research Mandate
- Severity: HIGH (promoted to CRITICAL when the deletion target is traceable to an active or blocked initiative and the deletion would fragment a planned unit of work).
- When: Any proposal to delete, remove, retire, or archive a file, function, exported symbol, type, enum, migration, table, environment variable, lint rule, test file, or documentation artifact. A removal proposal triggers this review even when the target has no callers or no change in behavior is expected. Applies whether the proposer is a human reviewer, an agent, or a continuous-integration automation.
- Binding rule for every prior deletion prohibition: this rule prescribes the research that must complete before any deletion-approval request reaches the authorizer. Complementary to the coverage-remediation deletion ban - that rule bans deletion as remediation for coverage findings; this rule regulates every other deletion request.
- Rule: A deletion proposal is not presented for approval until seven research sections are completed and recorded. The sections cover the origin and provenance of the target, the status of the owning initiative, the inventory of every consumer, the status of any replacement, coordination with the owning migration unit, blast-radius assessment, and governance gates. Every section produces an explicit result marker. The aggregate result drives a verdict; any verdict other than "SAFE" suspends the deletion proposal in favor of a findings-only report to the authorizer.
- Mandatory protocol (seven sections, all required):
  1. Origin and provenance - reconstruct why the target was created, under which initiative, on what date, by whom, and whether the target was scoped as transitional or permanent. An origin that cannot be reconstructed halts the protocol.
  2. Owning initiative status - determine whether the initiative that produced the target is still active, blocked, complete, paused, or archived. An active or blocked initiative whose remaining phases reference the target halts the protocol.
  3. Consumer inventory - enumerate every code, test, fixture, script, documentation, and long-lived-memory reference to the target, including every naming-case variation.
  4. Replacement assessment - compare the original feature contract with what ships for every external consumer. Identify each behavior that would disappear, including behavior planned but never wired up.
     - REPLACED: record the replacement code path and cited evidence of production use in this section. Trace a live caller to the shipped implementation or cite a verified production observation. Record contract parity for each consumer and the relevant lint or continuous-integration enforcement. A path alone, a passing build, zero callers or an empty table cannot establish parity.
       For stateful behavior, inventory the required outcomes before inspecting the candidate. For each consumer compare the normal path and each relevant transition (navigation, interruption, retry, teardown or ownership change). State who owns the in-progress work, what must survive, and the observable final result. A second renderer, shared class or matching return type proves reachability only. Attempt the transition most likely to break parity in an isolated run on the candidate revision. A source trace can disprove parity. A missing or failed run keeps section four PREMATURE. For a stateful REPLACED claim, use the parity check in the policy runtime guide. Review the inventory and run provenance before proposing SAFE; REVIEW_REQUIRED alone cannot pass section four.
     - RETIRED: use only when the feature owner explicitly ended the entire named behavior without a replacement. Cite the owner, decision date and source. Link the section three inventory showing no remaining callers or external consumers that depend on the target, including jobs and integrations. Cite the data removal plan covering affected records, retention, active holds and the approved disposition before deletion. For a target with no stored data, give evidence for that conclusion. If any of this evidence is missing, section four is PREMATURE. Track the missing retirement evidence without opening a build task for a documented retirement. A recommendation or zero callers alone cannot establish retirement.
     - Unfinished: if there is no replacement and no documented retirement, or a partial replacement leaves required behavior uncovered, section four is PREMATURE. Unverified parity is PREMATURE until checked. Record the missing behavior or verification as TODO in PROGRAM-STATUS (or the project's existing work tracker), link the entry and keep the target off the deletion list. In a read-only review, supply the exact TODO for the owner and mark the tracker update pending until recorded.
  5. Migration coordination - identify whether the owning initiative scheduled the deletion as part of a planned bundle with other changes. A piecemeal deletion that fragments a planned bundle halts the protocol.
  6. Blast-radius assessment - confirm that type-checking, tests, end-to-end suites, and workspace-boundary rules all stay green after the proposed deletion in a clean build.
  7. Governance gates - confirm that the path is protected, record whose approval is required, confirm that the archival destination is ready, and confirm that version history is preserved through move rather than erase.
- Verdict categories: SAFE - all seven sections passed; deletion may be proposed for approval. PREMATURE - section four or section five failed; deletion is not proposed, findings are reported. Preserve a section two FORBIDDEN or section one AMBIGUOUS stop in the final verdict and report any unfinished work alongside it. AMBIGUOUS - section one was inconclusive; further research is required. FORBIDDEN - section two shows the owning initiative is active or blocked on a phase that references the target; deletion is not proposed.
- Output format for every deletion proposal reaching the authorizer: the proposal includes a verdict block that lists a one-line result for each of the seven sections, the final verdict, and a recommendation. A SAFE block must cite the evidence for exactly one section four result, REPLACED or RETIRED. Either result passes only section four. Unresolved retention obligations or active holds prevent approval to destroy the affected data. A deletion request without this block is a protocol violation and must be rejected.
- Hard prohibitions:
  - Deletion proposal without a completed research block - forbidden.
  - Deletion proposal whose verdict is anything other than SAFE - forbidden.
  - Deletion of any symbol whose owning initiative is in active or blocked status without explicit owner handoff - forbidden.
  - Deletion of a target while its canonical replacement is only partially shipped or has not migrated every consumer - forbidden.
  - Silent cherry-picking of a single item from a planned deletion bundle that the owning initiative scheduled to land as a unit - forbidden.
  - Deletion of code whose origin cannot be reconstructed - forbidden; escalate as suspected incomplete feature.
- Failure patterns:
  - Treating a zero-consumer result as the only evidence for deletion.
  - Assuming a target is dead code without reading its header comment, JSDoc, or linked long-lived-memory references.
  - Skipping the owning-initiative status check.
  - Proposing deletion during a phase whose plan depends on the target still existing.
  - Submitting the deletion proposal before the replacement's contract-parity check.
  - Breaking a planned bundle into premature single-item deletions.
  - Omitting the verdict block from the proposal message.
- Remediation: if a proposal is made in violation of this rule, retract the proposal, complete the missing research sections, and resubmit with the verdict block. If a deletion has already shipped in violation, restore from version history and reopen the owning initiative's plan.
- Escalation: any violation - reject the deletion proposal, produce a findings report to the authorizer, and wait for either completed research or an owner-approved bundle kickoff.
- Related: the coverage-remediation deletion ban (QUAL-04), read-before-act (QUAL-03), ticket-inventory read-before-create (ORIENT-01), architecture-doc consultation (ORIENT-03), canonical uniqueness (SCC-11), orphan detection (SCC-11.1), no-deferral mandate (SCC-12), and rule-authoring discipline (GOV-15).
