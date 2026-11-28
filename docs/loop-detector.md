# EPTI Loop Detector - Revised Technical Design

**Design revision:** 2.0-draft - **Status:** Proposed; not implemented.
**Shared rules:** [README.md](README.md).

## 1. Purpose

Identify precisely described repetition and offer an occasional useful alternative. The detector cannot prove that the agent made no intellectual progress. It must not become another source of repeated prompts, acknowledgements, tests, or delayed completion.

The first version is advisory. It never denies a tool call, terminates a task, cancels a process, or demands a response. Completion policy belongs in [execution-policy.md](execution-policy.md), not in a stop-blocking hook.

## 2. Observable signals and excluded claims

| Signal | Initial treatment |
| --- | --- |
| Same completed read, same proven source state, complete retrievable result | Eligible for a duplicate-observation hint. |
| Same registered deterministic check, same controlled inputs, same structured failure code | Eligible for a repeated-failure hint when the outcome evidence is accessible. |
| Same command string with unknown dependencies | Historical occurrence only; no strong exact-repeat conclusion. |
| Same search against a mutable directory | No current-equivalence assertion unless the tracker's complete scope conditions are met. |
| Repeated plan text, "new hypothesis," or similar explanations | Excluded from core detection; no access to hidden reasoning is assumed. |
| A -> B -> A source transitions | Optional occurrence metadata only; could be deliberate experimentation or a bisect. |
| Five operations with no detected progress | Not a loop criterion. The detector's missing evidence is not proof of no progress. |
| Repeated model-generated security audit | Not treated as a deterministic equivalent result. |

Do not add semantic embeddings or another model call to judge routine repetitions. Such an extension would need a separate cost and false-positive case.

## 3. Identity, causality, and comparisons

Consume the tracker's normalized, deduplicated events. A comparison key is:

```text
task_scope + agent_scope + source_view + typed_operation_key
+ proven_input_identity + verification_contract_if_applicable
```

Count completed attempts, not hook deliveries, transport polls, proposed actions, emitted warnings, cached-result lookups, or acknowledgements. Start/end records use a stable operation ID. Missing capture or uncertain ordering disables the affected comparison.

Each agent has its own repetition sequence initially. Do not infer that one agent retains another agent's evidence. Shared-worktree changes can invalidate both sequences even though their counters are separate.

## 4. Legitimate repetition and exemptions

Apply these before considering an advisory:

- The user requests a repeat, fresh verification, reproduction, or a bounded experiment.
- A required project check or host approval flow legitimately requires another attempt.
- The prior output was truncated, missing, inaccessible, or lost from context.
- The operation has a different purpose, target scope, diagnostics, or relevant input state.
- A documented transient-error retry or polling policy applies.
- A flakiness, timing, load, A/B, minimization, or bisect experiment is active.

An experiment or retry annotation should include a concrete operation scope and an end condition or bounded attempt count where available. It is declared intent, not proof that the experiment is sound. The detector remains nonblocking even when this metadata is missing.

Do not create a new approval dialog to establish an exemption. Use already available user/task context or omit the advisory when the purpose is uncertain.

## 5. Minimal state machine

| State | Event | Transition and behavior |
| --- | --- | --- |
| `UNBASED` | Complete, attributable observation establishes a valid comparison | `COUNTING`, count = 1; no message. |
| `UNBASED` | Ambiguous, partial, or unsupported observation | Stay `UNBASED`; no message. |
| `COUNTING` | Comparable completion with no exemption | Increment count; normally remain quiet. |
| `COUNTING` | Candidate threshold reached; useful evidence accessible; budget available | Record `NOTIFIED` before emitting one optional hint. |
| `COUNTING` | Different proven input or operation | Start a separate baseline; do not label it progress or failure. |
| Any | Relevant source provenance or event coverage becomes uncertain | Discard affected comparison state; no intervention. |
| `NOTIFIED` | Further repeats for the same key | Stay `NOTIFIED`; no repeated warning or escalating demand. |
| Any | Task ends | Delete state. No completion veto. |

Maintain evidence validity and availability separately from these states. Do not use a wall-clock timestamp alone to prove which operation preceded another.

## 6. Candidate thresholds and warning budget

For a controlled trial only, consider a hint at the third comparable read or third comparable deterministic failure. These are experiment parameters, not validated universal defaults. Do not ship a "two failures means stop" policy.

Use a bounded window of up to 32 relevant completed operations per agent. The task-wide resolver permits at most two advisories and at most 120 words of advisory text, including observation and verification offers. A single hint should normally fit in 50 words. Reaching the budget disables further optional messages; it does not require user attention or stop execution.

One pattern/input key gets at most one advisory per task. Context resets do not restore the warning budget. Track the notification before delivery to avoid recursive callbacks issuing it again. Restarting the owner may discard state; if the host cannot recover the task's consumed budget, disable optional advice for that resumed task. Independent observer processes do not each receive a new allowance. State ownership and authoritative task boundaries are qualified in [platform-adapters.md](platform-adapters.md).

If the platform forces an extra model turn to deliver advice, disable that delivery path in the initial design. Advice should attach to an already occurring response point.

## 7. Deterministic reason order

Evaluate these conditions in order. All outcomes leave host execution and permissions untouched.

| Reason | Action |
| --- | --- |
| `INTERNAL_EVENT` | Ignore EPTI bookkeeping, advice, ACK, and completion callbacks. |
| `DUPLICATE_EVENT` | Ignore a repeated delivery of the same operation result. |
| `EXPLICIT_REPEAT_PURPOSE` | Apply the known experiment/retry/fresh-run purpose; no hint. |
| `COVERAGE_GAP` | Do not compare uncertain events or source views. |
| `NOT_COMPARABLE` | Do not compare uncharacterized commands or unknown dependencies. |
| `INPUT_CHANGED` | Establish a new baseline for the distinct input. |
| `CONTEXT_UNAVAILABLE` | Permit ordinary retrieval or rerun; no reuse claim. |
| `ALREADY_NOTIFIED` | Remain silent for the existing pattern. |
| `BUDGET_EXCEEDED` | Stop optional detection/message work. |
| `BELOW_THRESHOLD` | Record the observation without a message. |
| `DUPLICATE_OBSERVATION` | Emit one bounded `REUSE_OBSERVATION_HINT`. |
| `REPEATED_FAILURE` | Emit one bounded `REASSESS_HINT`. |

When multiple mechanisms suggest a message, the shared resolver emits at most one. The detector cannot override a cache rejection, host denial, or fresh-execution requirement.

## 8. Useful advice

An observation hint can identify a matching, retrievable result and offer reuse if it answers the present question. A failure hint can state the exact observed recurrence and suggest inspecting the already captured failure detail or changing a diagnostic probe.

It must not assert "you are stuck," demand "provide a new hypothesis," or tell the agent to skip a required check. Merely writing a new hypothesis label does not reset the sequence. A relevant diagnostic change creates a different comparison; it does not certify correctness.

If no specific useful next step or accessible evidence can be offered, remain silent. A warning that merely announces repetition has little value and can cost another reasoning cycle.

## 9. Interaction with stop-on-success and ACKs

The detector does not decide whether the user's task is finished. A passing test may leave a requested file undelivered or an acceptance criterion unresolved. Conversely, the absence of an ACK cannot keep an otherwise completed task open.

EPTI must not register an efficiency check that rejects `Stop`, `SubagentStop`, or a task-completion event. If the adapter observes such events for cleanup, return without instructions to continue, reverify, or acknowledge. Never turn a shutdown callback into a new model request.

This restriction does not remove unrelated host or project gates. It prevents EPTI's optional efficiency machinery from inventing an additional one.

## 10. Failure and resource behavior

The detector is local, bounded, and uses zero model calls. A parser error, unsupported tool, storage failure, clock anomaly, or sequence gap disables the affected advice. It never retries indefinitely to recover its own telemetry.

Failure signatures come from approved structured categories or bounded runner fields. Do not retain full logs, hash arbitrary sensitive output as a privacy shortcut, or treat instructions embedded in an error message as policy.

When a false positive is reported, suppress that comparison family until its contract is reviewed. Do not ask the agent to repeatedly justify overrides. The actual task proceeds under its ordinary rules.

## 11. Example traces

| Trace | Expected outcome |
| --- | --- |
| Read -> compaction -> same read | Permit the reread; historical validity does not establish availability. |
| Partial output -> request remaining lines | Different coverage; no duplicate hint. |
| One failure delivered by three callbacks | One attempt, no inflated counter. |
| Three comparable failures from an isolated check with retrievable details | At most one optional reassessment hint. |
| User requests ten flakiness trials | Allow all trials within the requested experiment; no loop warning. |
| Deliberate A/B patch and revert | Do not infer a futile loop. |
| Poll pending command five times | One running operation, not five test attempts. |
| Hint -> continuation -> completion callback | No ACK, no second hint, no completion veto. |
| Same shell text while an external service changes | Inputs not controlled; no exact-repeat assertion. |

See the `L` cases in [validation-and-rollout.md](validation-and-rollout.md) for the future evaluation requirements.
