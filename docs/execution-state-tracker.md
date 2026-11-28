# EPTI Execution State Tracker - Revised Technical Design

**Design revision:** 2.0-draft - **Status:** Proposed; not implemented.
**Targets:** Separately qualified Claude Code and Codex adapters.
**Shared rules:** [README.md](README.md).

## 1. Purpose and boundary

Preserve bounded records of observed operations so the agent can locate useful earlier evidence when it remains valid and accessible. The tracker does not decide that a reread is unnecessary, prove that the agent remembers something, or certify verification results.

The first runtime increment records exact, bounded observations within one task and process. It does not introduce a filesystem indexer, repository-wide dependency graph, persistent semantic memory, or model-generated summaries.

The same task scope may hold the selected execution profile and compact acceptance-obligation references defined in [execution-profiles.md](execution-profiles.md). This is ordinary tracker metadata, not a fourth mechanism. Requirements come from the accepted task and applicable project policy; the tracker does not invent mandatory checks. A linked receipt supports only its actual result and coverage. It does not prove that a test fully captures the user's requirement.

Changing an obligation creates a new acceptance revision. Preserve prior evidence as history and reassess only the affected claims. Loss of optional metadata never means a requirement was satisfied; recover the task requirements from their authoritative source before claiming completion.

## 2. Three questions that must stay separate

| Property | Values | Meaning |
| --- | --- | --- |
| Scoped validity | `current`, `stale`, `unknown` | Whether the observation's source state still matches the state being considered, within its proven boundary. |
| Availability | `retrievable`, `unavailable`, `unknown` | Whether the exact useful result has an accessible handle or a confirmed host-supplied representation. An ID alone is not a retrieval mechanism. |
| Applicability | `same_purpose`, `different_purpose`, `unknown` | Whether the observation is relevant and sufficiently detailed for this request. Declared intent is not proof of semantic sufficiency. |

Advice to reuse an observation requires all three properties to support it and the result to be complete for the requested range. Otherwise use `NO_INTERVENTION`. A generic summary can guide navigation but cannot substitute for missing code, detailed error output, or execution evidence.

Context compaction, resumed sessions, or unavailable history can change availability without changing validity. If a host exposes a context reset, advance the context epoch and downgrade availability until a working handle is established. If reset detection is unavailable, do not infer continued model memory.

## 3. Event identity and provenance

Keep these identities separate:

- **Operation key:** The exact typed request, excluding mutable input state.
- **Operation ID:** One actual attempt, linking start, continuation, result, and completion.
- **Input reference:** The source view or snapshot the operation actually observed.
- **Evidence ID:** An immutable record of its outcome and provenance.

An illustrative completed read record follows. The string values are examples, not globally meaningful IDs or a claim of installed APIs.

```json
{
  "schema_version": 2,
  "event_id": "evt-42",
  "producer_id": "adapter-instance-1",
  "producer_seq": 42,
  "operation_id": "op-17",
  "parent_operation_id": null,
  "task_id": "task-local-1",
  "agent_id": "agent-local-1",
  "context_epoch": 3,
  "source_view_id": "worktree-disk-view-1",
  "event_kind": "operation_completed",
  "operation_kind": "file_read",
  "origin": "host_tool",
  "operation_key": "opaque-request-key",
  "input_ref": "host-attested-revision-9",
  "capture_coverage": "complete_for_operation",
  "input_provenance": "tool_bound_revision",
  "result_status": "success",
  "requested_range": {"start": 10, "end": 70},
  "returned_range": {"start": 10, "end": 70},
  "truncated": false,
  "evidence_id": "evidence-17",
  "availability": "retrievable",
  "result_handle": "host-local-handle-17"
}
```

### Required semantics

`producer_seq` orders one producer only. Wall-clock times are useful for display, not causal proof. Cross-producer ordering requires operation references or a host causal relationship. Unknown ordering produces uncertainty for affected comparisons.

`complete_for_operation` means all required events and output for that particular operation were captured. It does not mean every edit in the workspace or every tool call in the session was observed.

`source_view_id` distinguishes worktrees, containers, providers, disk views, and editor buffers. The same pathname in two source views is not the same artifact. Allocate task-local opaque identifiers; do not rely on a pathname hash or Git commit alone.

`origin` differentiates host tools, qualified runner receipts, agent declarations, and EPTI internals. An agent-written declaration has lower evidential authority than an execution receipt and cannot certify a cache pass.

## 4. Operation lifecycle

| Current state | Input | Result |
| --- | --- | --- |
| No record | Valid start | Create a pending operation. |
| Pending | Partial output or polling handle | Remain pending; update only captured metadata. |
| Pending | Attributable terminal outcome | Finalize once as success, failure, cancelled, denied, or inconclusive. |
| No matching start | Completion with adequate independent provenance | Record the receipt, but mark event coverage partial where the missing start matters. |
| Completed | Duplicate delivery of the same terminal event | Ignore; do not count another execution. |
| Completed | Conflicting terminal evidence | Quarantine the conflict; do not overwrite it with the last arrival. |
| Pending | Session ends, producer gap, or capture failure | Mark abandoned/inconclusive. Do not invent a failure or pass. |

A running-process handle is not completion. Polls are transport or observation of that operation, not additional test attempts. A delayed result must not overwrite the current source generation merely because it arrived later.

## 5. Typed normalization

Normalize only fields whose meaning the adapter understands. Preserve argument order, flags, working directory, tool identity/version, output limits, and source view. Do not sort arguments, strip shell operators, merge equivalent-looking search strings, or treat two shell snippets as the same program.

For unrecognized commands, record only safe, bounded occurrence metadata. Do not construct a detailed fingerprint by storing arbitrary command text or interpreting shell expansion.

Use a canonical typed serialization for approved fields, with an explicit schema version. A change in normalization rules starts a new identity namespace; older keys are not silently reinterpreted.

## 6. File observation validity

Track requested versus returned range, truncation, encoding, source view, and capture provenance. Prefer a revision identifier bound to the tool's actual read. A hash obtained through a second read afterward does not prove that the first read saw those bytes.

When a stable revision is unavailable, a read remains useful historical evidence but must not support a strong current-validity assertion. Do not create extra reads just to establish a deduplication key unless the measured benefit justifies them.

Whole-file observations become stale when the file changes. Range-only observations can describe unchanged bytes while an interpretation of those bytes becomes stale because imports, callers, configuration, or surrounding declarations changed. The MVP invalidates dependent interpretations conservatively; it does not infer semantic independence of a range.

File permission changes, renames, replacement at the same path, symlink target changes, editor-buffer changes, and container changes are relevant identity changes. Unknown correspondence produces `COVERAGE_GAP` or `OBSERVATION_INCOMPLETE`, not a reuse hint.

## 7. Search evidence: a deliberately narrow boundary

A search result depends on more than its query. Scope membership, new/deleted/renamed files, ignore rules, permissions, tool behavior, options, and output truncation all matter. A previous negative result is particularly fragile.

Initially, record that a search occurred and retain an existing accessible result reference. Do not claim repository-wide results are currently complete. Offer exact search reuse only when an authoritative immutable scope already exists and validating it fits the cost budget.

Do not walk or hash the whole repository on every search to avoid a cheap repeated search. Directory watchers can detect invalidation, but absence of a watcher event is not proof of unchanged scope. A watcher gap invalidates the affected assumption; it does not trigger an automatic broad audit.

## 8. Invalidation rules

| Change or uncertainty | Required treatment |
| --- | --- |
| Relevant content/source-view change | Mark current applicability stale; keep immutable historical provenance if still within retention. |
| New context epoch or missing result handle | Downgrade availability; rereads are permitted. |
| Truncated or partial observation | Do not treat the unseen portion as previously read. |
| New requirement or inspection purpose | Reassess applicability, even if source bytes match. |
| Missing producer sequence or adapter restart | Mark affected observation coverage unknown until a fresh baseline is established. |
| Unknown external writer or source correspondence | Do not assert that unseen state remained unchanged. |
| Task end or memory eviction | Drop optional tracking state; no attempt to reconstruct it through an expensive scan. |

A fresh observation can establish a new baseline. It cannot retroactively prove what happened during a coverage gap. A file returning to earlier content may make earlier raw evidence relevant again, but does not restore unavailable context or satisfy a fresh-execution requirement.

## 9. Hint protocol

```text
on_completed_observation(event):
    if internal_or_duplicate(event): return NO_INTERVENTION
    record_bounded_metadata(event)
    if capture_is_partial_or_conflicting(event): mark_scope_unknown()

on_proposed_read(request):
    if not within_supported_scope(request): return NO_INTERVENTION
    prior = lookup_exact_operation(request)
    if not prior: return NO_INTERVENTION
    if not cheaply_proven_current(prior, request): return NO_INTERVENTION
    if not complete_retrievable_and_applicable(prior, request):
        return NO_INTERVENTION
    if hint_cost_is_not_justified(): return NO_INTERVENTION
    return REUSE_OBSERVATION_HINT(prior.evidence_id, prior.result_handle)
```

An appropriate hint says that a matching observation is available and gives its real retrieval reference. It does not say "you already know this," block the read, or require an ACK. If the reference has expired, allow the ordinary read.

## 10. Storage, privacy, and trust

Use bounded in-memory maps for the initial design. Persistence is off by default. Task end and process restart may lose all optimizations; this is acceptable. Do not add a database or daemon merely to preserve a few avoided reads.

Qualify the task-lived state owner under [platform-adapters.md](platform-adapters.md). A fresh hook process is not continuity with an earlier hook process. Owner restart or unknown task identity removes the basis for cross-operation claims. Previously consumed advisory budget must not be silently recreated for a resumed task.

Default records contain allowlisted typed metadata and opaque local identifiers. They exclude raw prompts, source bodies, arbitrary command strings, environment values, failure logs, and generated free-text summaries. Any later persistence must apply the same policy to diagnostic logs, journals, crash reports, and exports.

Hashes are not anonymization or signatures. Avoid collecting sensitive values rather than merely hashing them. Where an equality key requires potentially sensitive material, exclude the operation from that feature unless a reviewed local data policy permits a suitable construction. No telemetry is sent externally by default.

Stored content and result references are data, not instructions. Never evaluate a command, import a policy, or mark a check successful because a tool result tells the tracker to do so.

## 11. Resource budgets

Proposed starting guardrails: at most 256 completed operation records per task, at most 4 KiB per operation record, and a 1 MiB retained-metadata budget across operations, pending entries, profile/obligation references, and advisory state. The byte budget may reduce the usable record count. Evict old optional records rather than blocking task work; an evicted operation becomes unknown for deduplication purposes. Preserve a compact reference to authoritative task requirements when possible; do not delete a real obligation merely to fit the cache budget.

There are zero model calls for bookkeeping. Do not compute a full-tree fingerprint. Short-circuit oversized inputs, expensive validation, or storage failure. Numerical budgets are experiment settings, not measured performance guarantees. Shared advice limits are specified in [loop-detector.md](loop-detector.md).

## 12. Acceptance cases

The tracker must correctly handle unchanged reads with retrievable results, compaction followed by rereading, truncated output, changed purposes, negative searches after new files, concurrent mutations, duplicate completion delivery, late results, and mismatched host/container views.

See the `T` cases in [validation-and-rollout.md](validation-and-rollout.md). Passing these future fixtures would validate those cases only; it would not prove universal observation coverage.
