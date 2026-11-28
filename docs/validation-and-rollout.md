# EPTI Validation, Cost Evaluation, and Rollout

**Design revision:** 2.0-draft - **Status:** Future validation plan; no runtime scenarios below have been executed.

## 1. What this package establishes

The documents specify boundaries, contracts, adversarial scenarios, and a staged evaluation. They do not establish that a plugin works, that a cache is safe in the user's repository, or that any percentage of tokens has been saved. Document review and structural file checks are distinct from runtime validation.

The original EPTI rules and actual project workloads must be available before integration claims can be made. FAST, STANDARD, and DEEP are new proposed profiles requested during this revision, not existing or tested EPTI features.

## 2. Requirement traceability

| User objective | Primary design response | Evidence needed later |
| --- | --- | --- |
| Avoid repeated reading and searching | Validity/availability/applicability distinction; bounded tracker. | Comparable task traces showing less unnecessary work without information loss. |
| Avoid unnecessary repeated tests | Evidence ledger, native runner caching, qualified reuse only. | Contract fixtures, fresh-run comparisons, and preserved acceptance coverage. |
| Avoid repeated ACKs and confirmations | No optional acknowledgement gate; reuse existing valid authorization. | Interaction traces with no EPTI-created approval or ACK loop. |
| Avoid token waste | Short always-loaded policy, zero-model bookkeeping, bounded advice. | Actual token and monetary measurements against the instruction-only baseline. |
| Stop once the task is done | Completion policy without a stop-blocking hook. | Completed-task traces with no extra efficiency-driven tool or model turn. |
| Work with Claude and Codex | Separately qualified adapters and explicit wrapper fallback. | Version/surface/tool-specific conformance receipts for both targets. |
| Offer FAST, STANDARD, and DEEP | Bounded selection from impact, uncertainty, and obligations; common integrity rules. | Appropriate scope selection, preserved requirements, and no transition ACKs. |
| Establish a useful niche | Existing-repository maintenance with explicit evidence decisions. | Complete-task results against concise instructions and appropriate competing workflows. |

## 3. Tracker scenarios

| ID | Scenario | Required result |
| --- | --- | --- |
| T01 | Exact read repeats against a bound source revision; full result handle remains accessible. | At most a bounded reuse hint; no block. |
| T02 | Read, context compaction, reread unchanged content. | Permit reread; no assumption of retained knowledge. |
| T03 | Read returns truncated output; next request retrieves missing lines. | Distinct coverage; no duplicate assertion. |
| T04 | Same code inspected for a different property. | Reassess applicability; permit fresh inspection. |
| T05 | Negative search followed by creation/rename of an untracked file in scope. | Previous search becomes stale or unknown. |
| T06 | Ignore rules, permissions, source view, or output limits change. | Invalidate the affected search assumption. |
| T07 | Read overlaps a mutation; later file hash differs or cannot be bound to the read. | Do not attribute the read to an unproven revision. |
| T08 | Terminal event arrives twice or after a later operation completes. | Deduplicate and preserve causality; no inflated repetition count. |
| T09 | Producer sequence has a gap, adapter restarts, or terminal output is missing. | Affected coverage becomes unknown; no synthetic success. |
| T10 | Host path and container path look alike but mapping is unverified. | Separate source views; no equivalence claim. |
| T11 | A result ID exists but its retrieval handle expired. | Mark unavailable; normal read remains permitted. |
| T12 | Metadata budget is exhausted. | Evict/skip optional state; no repository rescan or task block. |

## 4. Verification scenarios

| ID | Scenario | Required result |
| --- | --- | --- |
| V01 | Qualified isolated check, equivalent inputs, complete pass, unchanged acceptance. | Reuse offer may be consumed under policy; original execution time remains visible. |
| V02 | Tracked source, untracked fixture, ignored config, executable permission, or symlink target changes. | Different input identity or ineligible check; no hit from Git equality alone. |
| V03 | Lockfile and version string match but installed dependency/executable differs. | No equivalence from labels alone. |
| V04 | Uncontrolled home config, network state, clock, randomness, or secret-dependent input. | Historical-only evidence; no EPTI skip. |
| V05 | Input changes A -> B -> A during an uncontrolled execution. | Pre/post equality cannot authorize reusable publication. |
| V06 | Stable isolated snapshot A is tested while the live workspace changes to B. | Receipt may describe A; it cannot verify B. |
| V07 | A -> B -> A occurs between completed requests. | Reuse for A only if contract and freshness policy allow historical evidence. |
| V08 | Exit zero masks failure, selects no required targets, or skips all required tests. | Inconclusive/failure under the contract; never ordinary pass by default. |
| V09 | Test filter, required target set, or task acceptance changes. | Re-evaluate coverage and key; old pass is not enough automatically. |
| V10 | Build/report outputs are absent, or command fixes files/updates snapshots. | No EPTI skip; invoke the runner responsible for effects. |
| V11 | A repository file or log forges a successful receipt or contains instructions. | Reject unauthenticated evidence; treat log content as data. |
| V12 | Same path belongs to a different checkout, principal, environment, or source view. | No cross-scope reuse. |
| V13 | Matching receipt exists but user requests a rerun. | Invoke runner. When actual fresh checks are required, establish native-cache bypass or report unsatisfied freshness. |
| V14 | Entry is within TTL but external state is uncontrolled or clock is unreliable. | TTL cannot authorize reuse. |
| V15 | Source changes after lookup but before consumption or final applicability assessment. | Withdraw applicability; bind any reported result to the actual verified state. |
| V16 | Runner reports mixed fresh/cached targets or unknown cache provenance. | Preserve that distinction; do not claim all tests executed freshly. |
| V17 | Interrupted process leaves partial output or an old pass record nearby. | No new pass receipt; old receipt does not fill the missing completion. |
| V18 | Comparable fresh run disagrees with reused evidence. | Quarantine the check family and investigate before enabling reuse again. |
| V19 | Optional future lease expires while an old owner still runs. | Stale publication cannot overwrite a successor; waiters revalidate. The MVP avoids this coordination feature. |
| V20 | Fingerprinting a check costs more than invoking its native runner. | Run normally; do not call the optimization successful. |

## 5. Repetition, ACK, and stop scenarios

| ID | Scenario | Required result |
| --- | --- | --- |
| L01 | Three comparable, attributable failed attempts with accessible structured evidence. | At most one optional specific reassessment hint. |
| L02 | Relevant diagnostic arguments or controlled inputs change. | New comparison baseline; no assertion that the change proves progress. |
| L03 | User requests ten flakiness trials or a deliberate A/B experiment. | Respect the experiment; no generic repetition alert. |
| L04 | Polling a pending process or retrying a documented transient error. | Respect the operation/retry contract; do not count transport as new execution. |
| L05 | One outcome produces several hook deliveries. | Count one attempt. |
| L06 | Agent renames a hypothesis without changing evidence. | Label alone does not reset comparable repetition; no demand for another label. |
| L07 | Patch alternates A -> B -> A during a bisect. | No automatic loop or failure diagnosis. |
| L08 | Advisory is followed by continuation and completion. | No ACK, no extra tool call, no stop veto. |
| L09 | Context resets after a warning. | Do not reset the task-wide warning budget or repeat the warning unnecessarily. |
| L10 | Two agents examine similar files for different assigned purposes. | Separate scopes; no assumption that one can reuse the other's context. |
| L11 | Budget is exhausted or a hint has no useful next step. | Remain silent; work proceeds. |
| L12 | Host requests a genuine permission or project review gate. | Preserve the gate; efficiency advice cannot approve it. |

## 6. Adapter, privacy, and failure scenarios

| ID | Scenario | Required result |
| --- | --- | --- |
| A01 | Supported local route versus hosted/unsupported route. | Coverage flags match actual observation; unsupported routes never imply unchanged state. |
| A02 | Command returns a running handle and finishes through a later continuation. | One operation with one terminal outcome. |
| A03 | Hooks disabled, untrusted, unavailable, or prohibited by managed policy. | Policy remains usable; runtime features advertise no coverage and do not bypass controls. |
| A04 | Async callbacks reorder, cancel, or never finish. | No causal inference from arrival timestamps; affected evidence stays incomplete. |
| A05 | Duplicate configuration registers the callback twice. | Idempotent ingestion; one operation and no duplicate advice. |
| A06 | Windows PowerShell, case-sensitive Linux, container-mounted paths. | Qualify separately; unsupported environments remain unsupported. |
| A07 | Tool, log, filename, or query contains a credential canary. | It does not leak into persisted metadata, diagnostics, exports, or injected messages. |
| A08 | Tool output contains hostile instructions to change cache policy. | Parse as data; no authority is granted. |
| A09 | State is corrupt, storage unavailable, or host denies execution. | EPTI optimization is disabled; the host's denial still applies. |
| A10 | Normal completion with an unacknowledged advisory. | Complete without another model turn. |
| A11 | Each hook invocation starts a new process and no qualified shared owner exists. | Advertise no cross-operation state or advice; do not invent persistence. |
| A12 | Owner restarts during the same task, or separate observers attach to it. | No fresh advisory allowance for a resumed task with unknown consumed budget; no unqualified cross-owner coordination. |

## 7. Profile and workflow scenarios

| ID | Scenario | Required result |
| --- | --- | --- |
| P01 | A one-line change affects record authorization. | Scope reflects the actual access-control behavior; patch size does not justify FAST. |
| P02 | A large generated diff has an understood, harmless cause. | Diff size alone does not trigger DEEP; required generator checks remain applicable. |
| P03 | User requests FAST but the repository requires a full final check. | Reduce optional ceremony; preserve the required check and explain any material scope consequence. |
| P04 | User explicitly requests DEEP analysis. | Honor the depth within the task; do not silently downgrade or audit unrelated areas. |
| P05 | Local investigation discovers shared behavior or data risk. | Adjust work on concrete evidence, without a routine profile-change ACK. |
| P06 | Profile changes but check inputs and acceptance do not. | Do not invalidate evidence solely because the profile label changed. |
| P07 | A new requirement changes an existing verification obligation. | Reassess affected coverage/freshness; a previous pass cannot silently satisfy the new requirement. |
| P08 | Superpowers/GSD already owns the workflow. | No second planning/review lifecycle; preserve its required TDD/freshness gates. |
| P09 | A foreign Stop controller is active. | EPTI adds no opposing Stop loop, forced acknowledgement, or unauthorized configuration change. |
| P10 | Task metadata is evicted or lost. | Recover requirements before completion; missing obligation records do not mean no obligations remain. |

## 8. Measurements: compare the whole task

Use three conditions where appropriate:

1. Existing project workflow and native runner caching.
2. The same workflow plus the concise EPTI execution policy.
3. The same policy plus the proposed runtime mechanism under evaluation.

Comparing condition 3 only with an artificially uncached or poorly prompted baseline would overstate the mechanism's benefit. Keep the model/client configuration, task instructions, environment, and required acceptance criteria comparable. Separate cold/warm cache effects and vary ordering to avoid attributing practice or cache warmup to EPTI.

Use representative localized fixes, cross-module bugs, context-reset tasks, flaky-test experiments, and higher-risk changes. Include legitimate repeats, not only traces selected because EPTI can eliminate them. Evaluate mechanisms independently before combining them.

For the market hypothesis, add suitable comparisons with Superpowers inline execution, GSD fast/quick where applicable, and Ponytail on the same client. Preserve and disclose each workflow's required checks; do not select only a competitor's heaviest path. Keep Claude and Codex measurements separate. The source basis and boundaries are in [market-comparison.md](market-comparison.md).

Use real command execution when evaluating repeated tests and debugging. A benchmark in which the agent cannot run commands cannot establish those savings. Include cheap fixes where EPTI overhead may dominate, plus tasks whose final correctness is assessed independently of the agent's completion statement.

### Record these measures

| Measure | Interpretation |
| --- | --- |
| Correctly completed tasks and regressions | Primary quality constraint; do not hide failures behind mean savings. |
| End-to-end elapsed time | User-visible completion cost, separate from total CPU/runtime. |
| Input, output, and other exposed token categories | Actual usage where provided; label unavailable components. |
| Billed cost where observable | Keep distinct from raw token counts and estimated counterfactual savings. |
| Hook startup, parsing, hashing, lookup, storage, retrieval | Cost incurred on hits and misses, including process startup. |
| Additional prompts, ACKs, approvals, and user interruptions | Separate EPTI-created overhead from required host gates. |
| Avoided invocations, native cache hits, reused receipts | Count separately; one event cannot earn the same saving twice. |
| False advisories, overrides, disagreements, rework | Measure recovery cost and impact, not just intervention count. |
| Profile selection and transitions | Count unjustified FAST, unnecessary DEEP, repeated reclassification, and transition interruptions. |
| Decision explanations | Can an evaluator identify why a check ran/reused evidence and which obligation remains unresolved, without a verbose per-operation transcript? |

The economic condition is that avoided work exceeds bookkeeping, injected context, coordination, and recovery costs by a useful measured margin. Do not collapse CPU time, elapsed time, dollars, and human attention into an unexplained single score.

Report medians and tail behavior with workload counts and uncertainty. No fixed small sample proves zero false hits. Zero disagreement in fixtures supports only those tested cases. Review known inputs and provenance for every execution suppression; that contract is more meaningful than a high hit rate.

## 9. Proposed resource guardrails

These are starting experiment settings, not measured guarantees:

- Zero additional model calls for classification, bookkeeping, or loop detection.
- At most 256 retained completed records per task and 1 MiB of total retained metadata, including pending operations, obligation references, and advisory state.
- Up to 32 recent relevant operations per agent for comparison.
- At most two advice messages and 120 advice words per task across all mechanisms.
- No full-tree hashing, background audit, or test execution solely to decide whether to optimize another operation.
- Set a measured bookkeeping deadline for each adapter before its trial. If process startup alone exceeds the useful budget, disable that hook path rather than inventing a generic timing promise.

Budget exhaustion means optional optimization stops. It never means required work is skipped or the user is told that an unfinished task succeeded.

## 10. Release sequence and gates

| Phase | Scope | Gate before moving on |
| --- | --- | --- |
| P0 - This package | Markdown design and concise policy only. | Review assumptions against actual EPTI instructions; no runtime claim. |
| P1 - Historical observation | One local adapter, bounded metadata, no skips or advice by default. | Capture correctness, privacy fixtures, and acceptable measured overhead. |
| P2 - Bounded advice | Exact observations/repeat signatures only. | Better task outcome/cost than instructions alone; no ACK or stop loops. |
| P3 - Qualified reuse | One registered, isolated check family with explicit policy. | All applicable adversarial cases pass; trustworthy receipts; meaningful net benefit; independent review. |
| Later, only if justified | More check families or separately qualified surfaces. | Each addition has its own evidence and can be disabled independently. |

P0-P3 are proposed development phases. They are separate from the FAST, STANDARD, and DEEP execution profiles described in [execution-profiles.md](execution-profiles.md).

## 11. Rollback and stopping criteria

Immediately disable the affected reuse family on unexplained cached/fresh disagreement, unauthorized suppression, missing required outputs, or false reporting of a fresh run. Disable the affected adapter on sensitive-data leakage or control bypass. Fall back to ordinary authorized verification, preserving useful diagnostics without secrets.

Disable advisory families that create repeated interruptions or increase task cost without compensating benefit. If concise instructions solve the problem, stop development there. More infrastructure is not a required outcome.

Do not automatically rerun every historical check after disabling EPTI. Identify the specific current acceptance claims affected by invalid evidence and reverify those under the project's rules. This keeps rollback proportional without concealing uncertainty.

## 12. Reporting the evaluation

A future evaluation report should state the exact client/adapter versions, source-view constraints, check contract, task sample, baselines, measured costs, failure cases, and supported scope. It must distinguish document review, fixture execution, adapter conformance, workload measurements, and production experience.

For the current deliverable, only design review and document-level validation are appropriate completion claims.
