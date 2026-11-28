# EPTI Design Review and Decision Record

**Design revision:** 2.0-draft - **Status:** Proposed design; no runtime implemented.

## 1. Overall assessment

The original proposal identified a real problem: small changes can trigger repeated investigation, verification, acknowledgement, and reporting. Its weak point was the boundary between remembering an operation and proving that repeating it is unnecessary.

The revision keeps the objective and the three mechanisms. It rejects broad automatic enforcement until observation coverage, evidence validity, and economic benefit are demonstrated. This is a deliberate reduction in the initial runtime scope, accompanied by a more precise specification of future reuse.

## 2. Material findings

| ID | Previous assumption or gap | Failure example | Revised decision |
| --- | --- | --- | --- |
| D01 | An unchanged observation can be reused. | The file was read before context compaction; only a vague summary remains. | Require relevant result availability as well as scoped validity. Permit rereading without penalty. |
| D02 | "Complete dependencies" can be recorded as a field. | A test reads a home-directory config, dynamic import, clock, or live service. | Input closure needs a qualified runner contract or isolation evidence. A declaration or checksum list alone is insufficient. |
| D03 | Stable before/after hashes establish a stable run. | A file changes A -> B -> A while a test executes. | Such hashes detect some changes but cannot prove stability. Require a runner-controlled stable snapshot for automatic reuse. |
| D04 | A successful command is a successful check. | A shell pipeline masks a failing test or a selector runs none of the required tests. | Preserve actual process status and runner selection/results; classify incomplete evidence as inconclusive. |
| D05 | Reusing a pass is equivalent to running a command. | The command must regenerate coverage, reports, artifacts, or a database state. | Exclude required side effects; use the native runner if outputs must be restored. |
| D06 | A new hypothesis or edit means progress. | The agent renames a hypothesis or alternates patches without new evidence. | Text labels do not reset counters. Only relevant observable evidence can do so, and ambiguity remains nonblocking. |
| D07 | Fixed repeat counts can safely request stopping. | A user requests flaky-test reproduction, polling, or A/B debugging. | Counts are candidate advisory thresholds with purpose-specific exemptions and cooldowns. No task termination. |
| D08 | Fail-open means allow execution. | A denied command is treated as allowed because EPTI failed. | Only the optimization fails open; host permission and execution decisions are unchanged. |
| D09 | Hooks imply full control. | A tool route has no callback, a continuation bypasses pre-hooks, or a cloud surface differs. | Declare capabilities per surface/version/tool route and mark observation gaps. |
| D10 | Fingerprints protect sensitive data. | Low-entropy search text or environment values can be guessed from unsalted hashes. | Avoid capturing secrets; treat hashes as sensitive metadata, not anonymization. |
| D11 | More cache hits imply savings. | Rehashing a repository and injecting warnings costs more than a 100 ms test. | Measure total task cost against an instruction-only baseline; short-circuit expensive eligibility work. |
| D12 | Safety requires broad audit fallback. | A harmless correction triggers a repository scan because a cache dependency is unknown. | Unknown reuse eligibility means execute the ordinary relevant check, not launch a larger audit. |
| D13 | Repeated acknowledgements are required protocol. | Every advisory message requests "ACK," generating another model turn. | Advice is informational and optional; preserve only genuine host/user/project approval requirements. |
| D14 | Stop-on-success should be enforced through Stop hooks. | A completion hook asks for another verification and perpetually prevents stopping. | Completion is a scoped agent policy; no completion-blocking EPTI hook. |
| D15 | A global cache is a reasonable first step. | Results cross worktrees, users, environments, or changed task requirements. | Start with one process/task and qualified local evidence. Sharing is deferred. |
| D16 | EPTI's existing architecture is known. | A prior explanation invents enterprise modes or mandatory audit layers. | State the evidence boundary. The newly requested FAST/STANDARD/DEEP profiles are proposals, not existing implementations. |
| D17 | Lightweight execution and remembered progress establish a niche. | Close alternatives already expose lighter paths, ledgers, and stale-report detection. | Position around a narrow maintenance evidence contract and validate it against appropriate competitor configurations. See the sourced [market comparison](market-comparison.md). |
| D18 | FAST and DEEP should use different cache standards. | FAST accepts a stale pass to meet a speed target; DEEP reruns everything without a reason. | Profiles select necessary work, while every profile preserves identical receipt integrity and active freshness requirements. |
| D19 | More workflow plugins yield stronger assurance. | Two frameworks independently launch plans, reviews, completion checks, or continuation prompts. | Select one workflow owner; EPTI supplies bounded evidence assistance when another framework owns the lifecycle. |

These examples are adversarial design scenarios, not incidents measured in the user's projects.

## 3. Reassessment of the earlier 17-section protocol

| Earlier section | Verdict | Replacement or qualification |
| --- | --- | --- |
| 1. Core objective | Keep and sharpen. | Minimize total cost per correctly completed task, subject to required checks and authorization. Do not optimize tool count in isolation. |
| 2. Automatic modes | Redesign after the user's updated request. | Introduce proposed FAST/STANDARD/DEEP profiles with a bounded selector based on impact, uncertainty, and obligations. Profile labels never reduce authorization or evidence standards. |
| 3. Repeated investigation prevention | Rewrite. | Reuse only when the evidence is valid, complete for the current purpose, and available. File reads after compaction or truncation are legitimate. |
| 4. Test deduplication | Narrow substantially. | Separate historical execution records, qualified reuse, and native runner caching. Unknown inputs, required fresh runs, and side effects require normal execution. |
| 5. Audit deduplication | Narrow. | Reuse scoped observations; do not generalize stale security conclusions. Current vulnerability feeds, changed threat assumptions, and user-requested fresh audits need fresh work. |
| 6. Tool call efficiency | Keep with economics. | Batch genuinely independent reads when useful. Do not make an extra model call before every tool to justify that tool. |
| 7. Subagent control | Keep as judgment. | Delegate when expected quality or elapsed-time benefit exceeds coordination cost. Do not impose a file-count rule or absolute ban. |
| 8. Minimal change policy | Keep. | Solve the requested problem without unrelated refactoring. Preserve clarity, security, accessibility, and required interfaces; minimum line count is not the goal. |
| 9. Planning efficiency | Keep with limits. | Do not produce plans for routine edits. Write a plan when coordination, uncertainty, irreversibility, or the user's request makes one useful. |
| 10. Stop-on-success | Keep as a completion policy. | Stop after the requested result, applicable verification, and delivery. Never force a process stop from a heuristic or reopen completed work through a hook. |
| 11. Token efficiency | Rewrite as context discipline. | Keep runtime instructions short; load detailed specifications on demand. Preserve useful failure evidence; measure tokens separately from billed cost and runtime. |
| 12. Loop protection | Replace the generic detector. | Begin with exact observable repetition. Exclude hidden reasoning, semantic plan comparison, generic no-progress scores, and automatic termination. |
| 13. Risk-based verification | Keep without a rigid matrix. | Choose checks from acceptance criteria and affected boundaries. A CSS or configuration edit is not automatically low risk. |
| 14. Communication | Keep and extend. | Remove repeated acknowledgements and redundant progress narratives, while respecting the host's reporting requirements. Final claims identify executed/reused/not-run evidence. |
| 15. Integration and precedence | Rewrite. | EPTI does not invent its own instruction hierarchy. Respect host/platform precedence and active project/user requirements. Resolve efficiency conflicts without silently weakening required controls. |
| 16. Operational procedure | Simplify. | Understand scope, reuse valid available evidence, change minimally, verify proportionally, deliver, stop. Do not create a separate ceremony or ACK for every step. |
| 17. Non-negotiable rules | Consolidate. | Use the shared invariants in README. Repeating them across every instruction file adds context and creates drift. |

## 4. Important distinctions

### 4.1 A repeated operation can be the cheapest correct operation

If a 20-line reread is cheaper than locating, validating, and reinjecting an old summary, reread. If a small deterministic check takes less time than establishing its reusable input closure, run it. Efficiency is a measured choice, not a prohibition on repetition.

### 4.2 Historical validity does not establish current acceptance

A previous unit test may still accurately describe an earlier execution while no longer satisfying the user's changed request. Acceptance criteria must reference the behavior they require; a passing formatter cannot discharge a behavior test, and an older test result cannot validate a new requirement merely because file hashes match.

### 4.3 A cache miss does not require escalation

The appropriate response to uncertain cache eligibility is usually ordinary targeted verification. Security or integration escalation depends on the change itself, not on EPTI's inability to optimize it.

### 4.4 A proposed dependency manifest is not a proof

The manifest is an implementation contract to validate. Any uncontrolled input breaks the basis for automatic reuse. An agent's own claim that it listed all inputs cannot certify its own test-skipping decision.

### 4.5 Runtime instructions and design specifications have different audiences

The agent needs a compact policy. A future implementer needs detailed data contracts, safety boundaries, and adversarial tests. Loading this entire design package on every small fix would recreate the waste the design is intended to reduce.

## 5. Decisions intentionally deferred

- Implementation language and persistent storage: choose after a real host adapter and workload are known.
- Distributed caches, leases, and cross-agent single-flight: unnecessary for the first single-process design.
- Automatic audit suppression: excluded until a specific audit's input and freshness contract exists.
- Semantic loop detection: excluded until an explicit benefit beats its false positives and model cost.
- Package/marketplace structure: choose after actual delivery surfaces and permissions are confirmed.
- Numerical savings targets: establish after representative measurements; no percentage promise is made.

## 6. Recommended sequence

Adopt concise instructions first. Evaluate a local observation-only prototype later if requested. Add bounded advice only after measuring its overhead. Add a single qualified verification family after adversarial validation. Stop expanding the plugin if the measured benefit does not justify the added machinery.

See [validation-and-rollout.md](validation-and-rollout.md) for what would constitute evidence of improvement and what must stop a rollout.
