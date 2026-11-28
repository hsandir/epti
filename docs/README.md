# EPTI Efficiency Mechanisms - Revised Design

**Design revision:** 2.0-draft - **Reviewed:** 2026-11-20
**Status:** Specifications only. Nothing in this package installs or implements a plugin, command, hook, cache, or test runner.

## 1. Decision

Keep the three proposed mechanisms, but substantially narrow their authority. Add the user-requested FAST, STANDARD, and DEEP profiles as new design options. Start with a short execution policy, a bounded evidence ledger, and quiet repetition advice. Introduce verification reuse only for individually qualified checks. Do not build a general command interception or test-skipping engine first.

The optimization target is **total cost per correctly completed task**, including agent tokens, tool execution, human interruptions, and rework. Fewer tool calls alone are not success. Correctness and required controls are constraints, not costs that can be traded away.

The proposed niche is **maintenance in existing repositories, with explicit reasons for the investigation and verification that a change needs**. EPTI should answer: what is already supported, which evidence remains usable, what changed, and what still needs checking? General simplicity advice, fast modes, progress ledgers, and report fingerprints already overlap with alternatives; the sourced comparison is in [market-comparison.md](market-comparison.md). A defensible advantage would require qualified integrations and measured results, not a new label for those features.

## 2. Evidence boundary and scope

This revision reassesses the four previously supplied design files and the earlier 17-section efficiency proposal. The original EPTI repository, deployed rules, and actual Claude/Codex installations have not been inspected. Earlier descriptions of EPTI enterprise features are not evidence that those features exist.

- FAST, STANDARD, and DEEP are newly proposed profiles in this revision, following the user's updated request. They are not presented as existing EPTI capabilities.
- A bounded profile-selection policy is designed here. No implemented selector, enterprise audit engine, public marketplace release, or global policy replacement is assumed.
- Claude Code and Codex are integration targets. Their documented capabilities differ; compatibility remains untested.
- The design includes illustrative JSON and pseudocode, not executable deliverables.
- The proposal must fit the user's actual EPTI rules when those become available. It does not silently override them.

## 3. Reading order

| File | Purpose |
| --- | --- |
| [design-review.md](design-review.md) | Decisions that changed, rejected alternatives, and reassessment of the earlier 17 sections. |
| [execution-policy.md](execution-policy.md) | Concise behavioral rules suitable for a later, deliberate merge into project instructions. |
| [execution-profiles.md](execution-profiles.md) | Proposed FAST, STANDARD, and DEEP scope, selection, transitions, and shared invariants. |
| [market-comparison.md](market-comparison.md) | Primary-source comparison, overlap, integration decisions, and proposed market niche. |
| [execution-state-tracker.md](execution-state-tracker.md) | Evidence, context availability, event identity, invalidation, privacy, and bounded storage. |
| [verification-cache.md](verification-cache.md) | Eligibility, input closure, race handling, result provenance, and explicit reuse semantics. |
| [loop-detector.md](loop-detector.md) | Observable repetition, legitimate retries, warning suppression, and recovery. |
| [platform-adapters.md](platform-adapters.md) | Documented platform surfaces, coverage limits, and adapter conformance requirements. |
| [validation-and-rollout.md](validation-and-rollout.md) | Adversarial scenarios, measurements, release gates, and rollback. |

Keep this full design package out of the agent's always-loaded instructions. Only the concise policy belongs there if the project owner chooses to adopt it. Load technical specifications when implementing or reviewing their respective mechanisms.

## 4. Alternatives considered

| Approach | Benefit | Cost or limitation | Decision |
| --- | --- | --- | --- |
| Instructions only | Lowest setup and runtime cost; available without plugin machinery. | Cannot reliably observe tool state or enforce deduplication. | Establish as the baseline and first useful deliverable. |
| Local evidence ledger plus bounded advice | Finds obvious repeated work without controlling arbitrary commands. | Coverage and context availability must be tracked; advice can itself become overhead. | Recommended first runtime increment. |
| Universal interception and persistent result cache | Potentially avoids more executions. | Cannot infer all inputs, effects, or tool routes; larger trust, race, and maintenance burden. | Rejected as the initial architecture. |

These are design recommendations, not implementation choices already approved or deployed by the user.

## 5. Responsibilities and limits

| Component | Owns | Must not claim |
| --- | --- | --- |
| Execution State Tracker | What was observed, by whom, in which scope, with what completeness and availability; references to current task obligations. | That the agent remembers a fact, that an unseen edit did not happen, or that a summary proves a test passed. |
| Verification Cache | Whether a qualified check has reusable execution evidence for the current request. | That an arbitrary successful shell command is a valid test, or that a historical pass proves new requirements. |
| Loop Detector | Evidence of repeated observable operations without a relevant change. | Access to hidden reasoning, certainty that a new hypothesis is meaningful, or permission to terminate the task. |
| Platform adapter | Capture and delivery capabilities actually demonstrated on a specific host surface. | Complete coverage because one hook or MCP tool works. |
| Shared policy resolver | A single, bounded suggestion from the three mechanisms, subject to host rules. | Authority to bypass permissions, fabricate output, suppress a required check, or expand task scope. |

The resolver is ordinary shared logic, not a fourth autonomous agent, background service, or model call.

## 6. Common invariants

1. **Uncertainty loses optimization, not authorization.** Missing or corrupt EPTI state disables reuse/advice. Any requested operation still passes the host's ordinary approval and safety gates. EPTI never grants permission.
2. **Historical evidence is not current execution.** Report whether a check executed, used runner-native cached execution, reused EPTI evidence, failed, was inconclusive, or was not run.
3. **Validity, completeness, and availability are separate.** An unchanged file may still need rereading after truncation, compaction, or a change in purpose.
4. **No universal equivalence inference.** Hashes compare recorded bytes; they do not prove complete dependencies, deterministic behavior, privacy, or authenticity.
5. **No optional acknowledgement gate.** Suggestions do not require an agent or user to reply "ACK." Required host permissions and project approvals remain intact.
6. **No forced completion.** Stop-on-success is a work policy. No EPTI Stop hook blocks completion, asks for another confirmation, or cancels a running operation.
7. **No inference from silence.** Missing events mean incomplete observation, not unchanged state or zero work.
8. **No new work solely to justify an optimization.** If proving safe reuse costs more than the check, run the check normally.
9. **No self-generated loops.** Internal EPTI activity, cache lookups, and warnings are not ordinary task progress events.
10. **No saving claims without measurement.** Benchmark proposals and budgets in this package are hypotheses until measured.

## 7. Decision contract

All mechanism outputs are internal records. They are not host permission responses.

| Decision | Meaning |
| --- | --- |
| `NO_INTERVENTION` | Do not add an EPTI message. The host handles the operation normally. |
| `REUSE_OBSERVATION_HINT` | The exact relevant observation is available and its scoped validity is established; offer its evidence reference. |
| `REUSE_VERIFICATION_OFFER` | Every reuse predicate in the cache design passed. A qualified wrapper may honor it only under the configured policy. |
| `REASSESS_HINT` | A specific repeat pattern warrants a different diagnostic action; no acknowledgement or block is imposed. |

Each decision contains `reason_code`, `evidence_ids`, `scope_id`, `expires_on`, and a bounded display message. No raw tool output is inserted as policy text.

Shared reason codes include `INPUT_CHANGED`, `CONTEXT_UNAVAILABLE`, `OBSERVATION_INCOMPLETE`, `COVERAGE_GAP`, `INPUT_CLOSURE_UNKNOWN`, `STABILITY_UNPROVEN`, `FRESH_EXECUTION_REQUIRED`, `SIDE_EFFECT_REQUIRED`, `RESULT_INCONCLUSIVE`, `AUTHORITY_UNVERIFIED`, `BUDGET_EXCEEDED`, `DUPLICATE_OBSERVATION`, and `REPEATED_FAILURE`. Mechanism-specific extensions must preserve these meanings.

## 8. Resolver order

1. Receive an observed or proposed operation and check its host/producer identity.
2. Exclude EPTI internal events and deduplicate event delivery.
3. Apply current user scope, host controls, project requirements, and freshness requirements. Do not reinterpret them as optional.
4. Determine whether the operation is even within the adapter's observed coverage.
5. Ask only the relevant mechanism: observation advice for a read; verification eligibility for a registered check; repetition detection for an eligible completed attempt.
6. If verification reuse is eligible, emit at most that one offer. Otherwise a specific reassessment hint takes precedence over a duplicate-read hint. Unknown evidence produces no intervention.
7. Apply the shared warning budget and cooldown. Never emit three separate messages for one operation.
8. Record the actual outcome, not the intended outcome. A suggested operation is not an executed operation.

The resolver must not turn a denied host operation into a cached success. Explicit fresh-run requests bypass EPTI reuse, while still respecting host controls.

## 9. Minimal implementation boundary, if later authorized

First runtime increment: one local process, one task scope, bounded in-memory metadata, optional host callbacks, and no external service. No universal filesystem watcher, semantic similarity model, repository crawler, distributed lock, cross-user cache, remote telemetry, or source archive is required.

That process must actually live across the task's observed operations. Standalone hook invocations do not share memory. The adapter must qualify an existing owner/transport as described in [platform-adapters.md](platform-adapters.md); otherwise only the instruction policy and per-invocation observations are available. No hidden daemon or persistence layer is assumed.

Verification reuse begins only after the advisory baseline proves useful and one check family qualifies. Prefer the project's existing runner cache; build no second artifact cache. Cross-process deduplication and persistent evidence are later options with independent justification.

## 10. What would invalidate this recommendation?

If measurements show that concise instructions solve the repeated-work problem, stop there. If advisory capture adds more tokens, latency, or interruptions than it saves, disable it. If the actual EPTI system already supplies a trustworthy ledger or runner integration, extend that component instead of duplicating it. If any reused pass is shown to be false, disable reuse for the affected check family pending diagnosis.
