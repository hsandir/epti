# EPTI Verification Cache - Revised Technical Design

**Design revision:** 2.0-draft - **Status:** Proposed; not implemented.
**Recommendation:** Historical evidence first; qualified reuse later.
**Shared rules:** [README.md](README.md).

## 1. The boundary that matters

Recording that a test passed is straightforward. Establishing that its result can replace a later execution is a separate, harder problem. A command name, Git commit, clean status, lockfile, tool version string, or set of observed file hashes does not establish every input the command can read.

The initial design records actual verification receipts and lets the existing runner execute, including its own cache behavior. It must not skip arbitrary shell commands. Later EPTI-level reuse is limited to individually qualified check families with an enforceable input contract, adequate result coverage, and a policy permitting historical evidence.

Bazel's documentation provides relevant background: hermetic execution isolates inputs from ambient host changes, and native caching can restore declared outputs. Those are properties of a qualified runner setup, not properties EPTI obtains by hashing a command. [Hermeticity](https://bazel.build/basics/hermeticity), [Remote caching](https://bazel.build/remote/caching).

## 2. Three distinct behaviors

| Behavior | What happens | Reporting |
| --- | --- | --- |
| Historical evidence ledger | Record a real previous execution; do not suppress new execution. | State original outcome and scope; no assertion that a current requirement is satisfied. |
| Native runner caching | Invoke the runner; it determines whether to execute or reuse its own action results and outputs. | Preserve runner-reported provenance. Invocation does not automatically mean underlying tests executed freshly. |
| Qualified EPTI reuse | An explicit wrapper accepts an eligible historical receipt instead of invoking the check. | Report `reused_pass`, original execution ID/time, checked state, and why reuse was permitted. |

Only the third behavior suppresses a check invocation. It is opt-in per qualified contract, not a blanket setting for all tests. A hook denial is never a successful cached result.

## 3. Eligibility registry

Every check family proposed for EPTI reuse must define and validate all the following:

| Contract element | Required evidence |
| --- | --- |
| Identity | Stable check ID, contract version, adapter version, and trusted producer. |
| Invocation | Actual executable/wrapper identity, exact argument vector, effective working directory, and semantics of nested scripts. |
| Input closure | A runner-controlled input boundary covering source, tests, fixtures, configurations, installed dependencies, toolchain, relevant platform properties, and allowed environment inputs. |
| Stable execution | Immutable or equivalently controlled inputs for the duration of the run, bound to the resulting receipt. |
| Determinism | A reviewed check contract with uncontrolled network, clock, randomness, and ambient state excluded. This is a maintained property, not a proof inferred by EPTI. |
| Completion | Versioned structured parser that distinguishes full completion from empty selection, partial work, failure, cancellation, or unavailable output. |
| Coverage | Required targets and expected exclusions, including whether selected tests actually completed and whether skips are acceptable. |
| Effects | No required persistent outputs or side effects that would be lost by skipping execution. |
| Acceptance | Current task requirements and freshness policy explicitly permit historical evidence for this check. |
| Economics | Lookup, validation, and communication cost is materially lower than invoking the already optimized runner. |

An agent-written `dependency_coverage: complete` flag is not evidence. Unrestricted dynamic imports, arbitrary shell expansion, home-directory reads, mutable external symlink targets, or secret-dependent inputs make a check ineligible until a trustworthy runner contract controls them.

Registration itself does not authorize execution. Host permissions, project rules, and user scope still apply. Repository content cannot self-approve a new reuse contract.

## 4. Initial exclusions

Exclude arbitrary shell commands, live integration/E2E tests, nondeterministic tests, network-backed checks, current vulnerability scans, deployment/release gates requiring fresh execution, migrations, data mutations, snapshot-update commands, fixing linters, generators, and checks that must produce current coverage/reports/artifacts.

A unit test or type check is a candidate, not automatically eligible. A static check also needs a completion contract; counting tests is meaningless for a formatter or type checker. If no practical check family qualifies, keeping an evidence ledger is an acceptable final architecture.

When outputs are required, invoke the project's established runner and let it validate/restore its own declared artifacts. Do not create a new content-addressable artifact store merely to avoid a test invocation.

## 5. Input identity and key construction

Use a versioned canonical record of approved typed fields:

```text
key = digest(
  schema_version,
  principal_scope, task_scope, source_view_scope,
  check_contract_id_and_version, adapter_version,
  runner_bound_input_snapshot,
  executable_and_dependency_identity,
  exact_invocation_semantics,
  controlled_environment_contract,
  selected_target_and_fixture_identity,
  acceptance_and_freshness_policy_revision
)
```

No generic shell normalization is permitted. Preserve argument order, interpreter identity, wrapper/script content, working directory, and environment semantics. Human-readable command display is separately redacted and cannot be the authority for equivalence.

A lockfile identifies intended dependency resolution, not necessarily installed package bytes. A version string may not identify the actual executable. Prefer authoritative runner identities over independently rediscovering an entire dependency tree.

Secrets are not stored or casually hashed. Initially exclude secret-dependent checks. An ordinary hash is neither authentication nor anonymization. A local cache cannot defend against arbitrary code running with unrestricted access to the same cache-writing credentials; claim no such boundary without execution isolation.

## 6. Acquisition, execution, and publication

1. Establish the qualified contract and actual input snapshot before execution.
2. Execute against that stable snapshot under the runner's isolation/control contract. Merely computing pre/post hashes is insufficient.
3. Capture the actual process outcome and structured runner result. A returned process handle or partial log is not completion.
4. Validate expected selection, required targets, allowed skips, result format, and absence of required lost effects.
5. Confirm that the result is bound to the snapshot actually used. Publish an immutable receipt once, with the original times and provenance.
6. Associate the receipt with current acceptance only when the current relevant state and policy match. A concurrent live-workspace edit can leave the historical receipt valid for its snapshot while making it inapplicable to the current task.

### Why before/after hashes are not enough

If an input changes A -> B -> A while the test reads it, initial and final hashes match although the process may have observed B or a mixture. Watchers can also miss changes. Such signals can invalidate evidence, but they cannot generally prove isolation. Bazel itself documents concurrent-input modification as a cache-correctness concern. [Remote caching: known issues](https://bazel.build/remote/caching#known-issues).

The revision therefore does not promise safe generic reuse in a mutable workspace. Without a qualifying stable-input contract, the result remains historical only.

## 7. Evidence receipt

The following is an illustrative record, not an implementation or a self-certifying schema:

```json
{
  "schema_version": 2,
  "receipt_id": "receipt-17",
  "producer_id": "qualified-adapter-1",
  "check_id": "registered-check-1",
  "contract_version": "1",
  "adapter_version": "1",
  "task_scope": "task-local-1",
  "source_view_scope": "worktree-view-1",
  "input_snapshot_ref": "runner-snapshot-A",
  "input_contract_ref": "isolation-contract-1",
  "invocation_digest": "opaque-approved-invocation-digest",
  "started_at": "2026-11-20T15:00:00Z",
  "completed_at": "2026-11-20T15:00:02Z",
  "process_exit_code": 0,
  "runner_status": "pass",
  "execution_origin": "process_executed",
  "coverage": {
    "selection_ref": "targets-3",
    "selected": 3,
    "completed": 3,
    "skipped": 0,
    "required_targets_satisfied": true
  },
  "required_persistent_effects": false,
  "publication_status": "complete"
}
```

Only the qualified adapter can populate authoritative result fields. The cache validates their contract and provenance; the presence of a JSON boolean alone proves nothing. Receipt timestamps are immutable. A reused result gets a separate reuse-decision timestamp and original receipt reference.

## 8. What counts as pass?

Require the real runner outcome and sufficient coverage under the contract. Reject masked subprocess failures, unexpected zero-selection runs, all-required-tests-skipped results, interrupted runs, incompatible reports, and lost terminal output.

For example, pytest distinguishes no collected tests from success in its exit codes. This illustrates why a runner-aware parser is needed; a generic string containing "PASS" is inadequate. [pytest exit codes](https://docs.pytest.org/en/stable/reference/exit-codes.html).

Coverage means the required targets completed according to the check's contract, not that the test suite proves the whole application correct. A passing check whose assertion scope does not cover the changed requirement cannot discharge that requirement.

Failures remain useful diagnostics but are not reusable successful verification. No negative cache may stop a newly justified retry.

## 9. Reuse decision

```text
evaluate_reuse(request):
    if request.demands_fresh_invocation: return RUN_NORMALLY
    contract = qualified_registry.lookup(request.check_id)
    if not contract: return RUN_NORMALLY
    if not current_policy_allows_historical_evidence(contract, request):
        return RUN_NORMALLY
    if not contract_has_complete_controlled_inputs_and_stable_execution():
        return RUN_NORMALLY
    if required_effects_or_uncontrolled_external_state(): return RUN_NORMALLY
    if validation_cost_exceeds_budget(): return RUN_NORMALLY
    identity = obtain_authoritative_current_input_identity()
    if identity.unknown: return RUN_NORMALLY
    receipt = lookup_matching_trusted_receipt(identity, contract, request)
    if not complete_positive_result_with_sufficient_coverage(receipt):
        return RUN_NORMALLY
    if freshness_or_scope_mismatch(receipt, request): return RUN_NORMALLY
    return REUSE_VERIFICATION_OFFER(receipt)
```

`RUN_NORMALLY` means proceed through the host's normal authorization and available execution path. It does not mean EPTI grants permission, launches extra checks, or claims execution succeeded.

The consumer revalidates the decision at consumption against the same scope and policy. Bind reporting to the identified verified state; a known intervening edit withdraws current applicability. Do not silently relabel an earlier state as the current one.

## 10. Freshness, user repeats, and native caches

Distinguish these requirements explicitly:

- **Run the command again:** bypass EPTI-level reuse and invoke the runner. Preserve any native-cache provenance in the report.
- **Execute the underlying checks freshly:** additionally disable applicable native result caches through the runner's documented mechanism. If the adapter cannot establish this, the fresh-execution requirement remains unsatisfied.
- **Reuse acceptable equivalent evidence:** a qualified historical receipt may satisfy the declared requirement.

TTL limits retention or an explicit freshness policy. Being younger than one hour does not prove valid inputs. Age alone does not invalidate a truly identical deterministic result unless the acceptance policy requires it. Clock uncertainty prevents time-based freshness claims; use monotonic local time for same-process durations.

If source state returns A -> B -> A between completed requests, an earlier receipt for A may become applicable under content-based reuse. A requirement to verify after the most recent edit still requires the specified fresh execution.

## 11. Reporting contract

| Disposition | Permitted statement |
| --- | --- |
| `executed_pass` | The required check actually executed and passed for the identified input state. |
| `runner_cached_pass` | The runner was invoked and reported a cached successful result. |
| `runner_mixed_pass` | The runner reports some targets executed and some were cached; preserve target provenance. |
| `reused_pass` | EPTI reused the named original receipt under the current policy; no new check invocation occurred. |
| `executed_fail` | An actual check execution failed; preserve relevant outcome evidence. |
| `inconclusive` | Completion, provenance, required coverage, or freshness could not be established. |
| `not_run` | The check was not run and no qualified evidence satisfied it. |

Do not infer fresh execution when the runner cannot disclose its cache origin. Unknown provenance cannot satisfy a fresh-execution requirement. A mixed or cached runner result is not automatically eligible for EPTI reuse unless the qualified contract attests the original execution and controlled inputs.

## 12. Concurrency and persistence

The first design uses one process/task and atomic publication of completed in-memory receipts. Parallel identical runs are allowed; duplicated safe work is preferable to introducing an unreliable coordination system.

No distributed lock, remote shared cache, or cross-session single-flight is required. If later introduced, lease expiration must not let an old owner publish over a successor: publication needs enforced fencing, bounded waiting, and revalidation by each waiter. A lease timeout does not terminate the old process.

Persistent storage, if later justified, lives outside repository-controlled paths, uses bounded records and appropriate local access controls, and treats imported records as untrusted. Hash equality does not authenticate a record's author. No raw logs or secrets are needed for the baseline receipt.

## 13. Failure behavior and economics

Corruption, missing records, unsupported parsers, unknown inputs, changed policy, or excessive validation cost result in normal authorized execution. They never trigger a fabricated pass or an automatic full-suite audit. If execution is unavailable, report that limitation.

Any unexplained disagreement between a reused result and a comparable fresh run quarantines that check family's reuse eligibility. Do not continue skipping while investigating.

Measure lookup, fingerprinting, parsing, storage, extra context, and recovery cost against the same project runner with its normal native caches enabled. Avoid double-counting native cache hits as EPTI savings. Cheap checks should run normally when validation costs more.

See the `V` cases and measurement design in [validation-and-rollout.md](validation-and-rollout.md). No cache implementation, runtime safety test, or savings measurement has been performed for this package.
