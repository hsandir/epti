# EPTI FAST, STANDARD, and DEEP - Proposed Execution Profiles

**Design revision:** 2.0-draft - **Status:** New design options requested by the user; not existing or implemented EPTI modes.

## 1. Purpose

Provide three understandable choices for how much investigation, coordination, and verification a task needs. Keep the same evidence standards and authorization boundaries in all three. A profile changes the work selected for a task; it does not grant new permissions, prove a cache valid, or select a model's reasoning level.

The proposed profiles are **FAST**, **STANDARD**, and **DEEP**. An optional automatic selector chooses among them; `AUTO` is a selection preference, not a fourth workflow. STANDARD is the fallback when there is insufficient evidence to justify FAST and no concrete trigger for DEEP.

These names refer only to EPTI process scope. They are not Claude's model-speed feature, a Codex permission setting, or a token quota.

## 2. Common invariants

Every profile preserves host authorization, project gates, acceptance criteria, truthful result reporting, scoped source identity, and the cache eligibility rules. No profile requires optional ACKs. No profile is allowed to fabricate completeness, ignore a known blocker, or force termination through a Stop hook.

The efficiency objective is the same: perform sufficient work, reuse trustworthy and available evidence where permitted, deliver the requested outcome, and stop optional work. DEEP still stops when its scoped objectives are met.

## 3. Profile comparison

| Dimension | FAST | STANDARD | DEEP |
| --- | --- | --- | --- |
| Intended use | Understood, localized, readily reversible changes with bounded impact. | Ordinary features and fixes across known related components. | Material security/data/correctness risk, substantial uncertainty, or explicitly requested deep analysis. |
| Investigation | Target code and necessary immediate context. | Affected interfaces, dependencies, and relevant existing tests. | Explicit impact boundaries, invariants, failure scenarios, and relevant cross-component effects. |
| Planning | No separate planning artifact by default. | A concise sequence when it reduces uncertainty or coordination cost. | A scoped written plan when useful for critical decisions or the user's request; no automatic repository-wide specification. |
| Implementation | Small maintainable correction. | Focused changes following project structure. | Staged changes with reversibility and migration/rollback reasoning where applicable. |
| Verification | Minimum relevant evidence plus mandatory project checks. | Targeted behavior and affected integration/regression checks. | Scenario-driven verification of critical invariants, negative paths, and applicable recovery behavior. |
| Review | Focused self-review; independent review only when required or particularly useful. | One useful review of the stable change if warranted. | Independent challenge of material risks when it adds evidence or policy requires it. |
| Delegation | Usually one agent; no absolute prohibition. | Independent workstreams only when beneficial. | Independent analysis/review where it reduces blind spots; no fixed agent count. |
| Documentation | Only requested or necessary updates. | Changes to contracts or usage when needed. | Material decisions, evidence, and unresolved risk, proportionate to the request. |
| Completion report | Brief change/evidence/limitation summary. | Concise behavior and verification summary. | Structured findings and scoped evidence; distinguish remaining uncertainty. |

None of these cells means "always run exactly one test," "always run the full suite," or "always ask for approval." Specific requirements determine the necessary work.

## 4. Selection rules

Selection uses the agent's ordinary assessment of the request and available project evidence. Do not add another model call, full-repository scan, or large classifier prompt solely to choose a profile.

### FAST requires positive reasons

Choose FAST when the intended behavior is understood, the change's affected boundary is narrow, recovery is straightforward, and the required verification is known. A small patch is not sufficient evidence by itself. A label change in a generated or safety-critical flow may need more investigation than its line count suggests.

### STANDARD is the default for ordinary uncertainty

Choose STANDARD when related modules or interfaces need investigation, a normal feature is being added, or the scope is not yet narrow enough for FAST. One failing test or an unknown dependency is not by itself a reason for DEEP.

### DEEP requires an identified reason

Choose DEEP when the actual behavior being changed affects authorization, money movement, persistent data integrity, irreversible transformations, critical concurrency, a widely shared contract, or similarly material consequences; when cross-component failure remains poorly explained; or when the user explicitly requests deep analysis.

Path names and keywords alone are not triggers. Updating an example in an authentication document is not equivalent to changing authorization logic. Explain the affected behavior rather than invoking an unexamined risk label.

## 5. User choice and profile transitions

The user may explicitly request any profile. Respect an explicit DEEP request, while keeping the analysis tied to the task. An explicit FAST request reduces optional ceremony but cannot remove required verification or authorize a dangerous action.

If new evidence raises the required work, state the concrete reason in one brief update and proceed within existing authorization. Ask only when the new work changes a decision the user must make or exceeds authorization. Do not ask for an ACK merely to move from FAST to STANDARD.

Examples of justified transitions:

- FAST -> STANDARD: a local UI fix actually changes a shared validation utility.
- STANDARD -> DEEP: an API fix changes which users can access records, or a migration's rollback is uncertain.
- STANDARD -> FAST: targeted inspection establishes a truly isolated correction with known checks, and the user did not explicitly require deeper work.

Do not repeatedly reclassify after every tool call. Reassess on material new evidence or a new user requirement. Do not downgrade a user-requested DEEP analysis silently. Never use a cheaper profile to make an unresolved verification obligation disappear.

## 6. A compact task record

Use one compact record in the existing tracker when a runtime is later built. For a simple task it may remain internal and ephemeral; no new Markdown file or progress checklist is mandatory.

```json
{
  "task_id": "task-local-1",
  "selected_profile": "STANDARD",
  "selection_source": "automatic",
  "selection_reason": "shared validation behavior changes",
  "baseline_ref": "task-start-state",
  "acceptance_ids": ["A1"],
  "obligations": [
    {
      "id": "O1",
      "acceptance_id": "A1",
      "check_id": "registered-validation-check",
      "requirement_source": "project-policy",
      "freshness": "historical-evidence-permitted",
      "status": "pending",
      "evidence_ref": null
    }
  ]
}
```

The record maps requested behavior to required evidence. It is not proof that the proposed test covers the behavior. Coverage judgments remain explicit engineering judgments unless a project contract defines them. Receipt references, not self-reported "done" strings, support completed verification claims.

An obligation can be pending, satisfied, blocked, or not applicable with a reason. A failed optional optimization does not create a new obligation. A changed requirement may add or revise obligations; valid unrelated evidence remains useful.

## 7. How the three mechanisms serve every profile

| Mechanism | FAST | STANDARD | DEEP |
| --- | --- | --- | --- |
| Execution State Tracker | Minimal scope and evidence references; avoid tracking that costs more than rereading. | Record affected interfaces and required-check references without building a global graph. | Preserve provenance across relevant workstreams and context resets; separate observation from inference. |
| Verification Cache | Normally invoke cheap checks; reuse only qualified evidence when economical. | Reuse eligible scoped results; rerun affected checks when needed. | Same safety predicates; more checks may require freshness or be ineligible due to external state. |
| Loop Detector | Quiet, exact-repeat hints within the shared budget. | Same rules; legitimate debugging retries remain permitted. | Same rules; experiments and independent challenges are not called loops merely because they repeat work. |

Cache standards do not become weaker in FAST or stricter merely because a label says DEEP. The actual check and acceptance contract determine eligibility. A profile transition alone does not invalidate a receipt; a resulting change in required scope, freshness, or policy can.

## 8. One workflow owner

EPTI can operate as the primary maintenance workflow or as an evidence/advice companion to another workflow. These are integration arrangements, not additional execution profiles.

If Superpowers or another framework owns planning and implementation, EPTI must not start a second planning/approval/review lifecycle. It can supply its bounded evidence and advice, while the active host instruction hierarchy remains authoritative. Conversely, adopting EPTI as the primary workflow requires a deliberate configuration review before disabling or changing another installed framework.

The design does not claim that EPTI can override a third-party skill's hard gate. Conflicts must be resolved in the actual authorized configuration, not through a prompt that silently says "ignore the other plugin."

## 9. Worked choices

| Request | Initial choice | Why and sufficient evidence |
| --- | --- | --- |
| Correct a nonfunctional label in an existing component | FAST, if dependencies are understood. | Inspect relevant rendering/localization and the resulting change; apply required lightweight checks. |
| Fix a browser-extension selector without changing data handling | FAST or STANDARD depending on page-state uncertainty. | Reproduce the target page condition and validate the affected extraction path. No automatic whole-extension audit. |
| Add a field used by UI, API validation, and persistence | STANDARD. | Verify the related contract and affected integration behavior. |
| Change a role check that governs record access | DEEP. | Verify allow/deny boundaries and relevant regression/security cases; line count is irrelevant. |
| Change a migration that transforms production data | DEEP. | Examine data integrity and recovery under actual project requirements. Execution authorization remains separate. |
| Reproduce an intermittent error repeatedly | STANDARD or DEEP based on impact. | A bounded experiment is purposeful work; repetition is not automatically waste. |
| Reassess these designs and competing approaches | DEEP, explicitly requested. | Research primary sources, challenge assumptions, revise documents, and distinguish proposals from implemented behavior. |

## 10. Evaluation requirements

Measure false FAST selections, unnecessary DEEP selections, transition frequency, user interruptions, and total task cost, alongside outcome correctness. Do not optimize selection accuracy against file-count labels.

Include a one-line high-impact change, a large harmless generated diff, an initially local bug with shared effects, an explicit DEEP request, and a FAST request with mandatory checks. All profiles must pass the same no-fabrication, no-ACK-loop, authorization, and evidence-provenance cases.

The profiles are intended to make work scope predictable. Their names alone are not a defensible market differentiator; see [market-comparison.md](market-comparison.md).
