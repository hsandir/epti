# EPTI V2 design comparison

This is a comparison of the published code at `v0.4.2`, commit `210d68f8`, with design revision (3) dated 2026-11-28. The source is the shared design file with the (3) suffix. Both EPTI 0.4.2 and EPTI-Context 0.1.1 are in scope. The design remains the source of requirements.

Revision (1) defined the decision contract, two independent products, R01-R40 and 65 acceptance cards. Revision (2) retained that scope and added R41-R48 and 20 token cards. Revision (3) resolved the host threshold, recipe registration, decision precedence, project identity, cost and user-study questions in sections 3.6 and 22.7. The previous designs describe the development of the requirements. The first design also identifies the A2 benchmark reference. A document alone cannot produce an A2 benchmark result.

## What to retain

Keep the seven main skill entries and the independent Context entry, profile names, existing rule IDs, project-required checks, visible evidence limits, and the source-to-Codex build. The E2E skill already accepts a matching browser or automated run, keeps production read-only, and requires an authorized isolated write target and verified cleanup. Context already has local readers, a passive hook, exact thread selection when a thread ID is supplied, and synthetic fixtures for both hosts. Preserve these behaviors when connecting the new code.

## Behavior and acceptance

The last column names tests to establish the new guarantee. These are design acceptance criteria. The executed baseline checks are recorded separately below.

| Requirements | Published behavior | Revision (3) change | Acceptance example |
| --- | --- | --- | --- |
| R01, R06, R12, R13, R40 | Skills describe scope, evidence and gaps. The E2E output ends in ready or not ready. There is no decision runtime. | Tie a decision to accepted, revision-bound claims and required assertions. Separate applicability, mandate, lifecycle, evidence and scope verdict. Keep the pure payload separate from its stored identity. | CORE-03/05/08. Exercise all 12 applicability and observation cells. Empty inventory cannot pass. A definite applicable refutation wins over an unrelated gap when global authority is known. |
| R02, R04, R33, R39 | Status describes configuration. Skills support inline output and coexist with other workflows. | Record observed host capabilities, support a readable no-runtime path, expose reasons and one suitable next check, and preserve machine values across languages. | UX-01/02/03 and HOST-03/07. Repeat with no shell, no write access and a missing verifier. Check the actual capability and output shown. |
| R07, R08, R09, R25, R37, R38 | The domain matrix sets audit breadth. A project overlay can add checks, exceptions and exclusions. The audit selects its profile before reading that overlay. | Resolve policy authority and revision first. Select complete rules by facts, preserve mandatory checks in every profile, and bind each exception to its authority, scope and expiry. | RULE-01 through RULE-04. Test positive, negative and unknown predicates for all 119 IDs. A retryable webhook must reach JOB-05. A branch edit cannot approve its own exception. |
| R03, R05, R10, R11, R26, R29 | Skills ask the host to run checks and cite results. A project reuse policy can qualify old evidence. There is no executable registry or independent authority resolver. | Separate proposed recipes, registered definitions, grants to execute, observed assertions, and evidence from local, CI, browser and human sources. Bind each to subject, inputs, environment and freshness. | RUN-01/02/03, SEC-02 and HOST-02. Start with an empty registry. Authorize check A and deny B on each host. Observe A's assertion, zero B executions, and rejection of a changed reporter. |
| R14, R15, R16 | E2E already checks preconditions, redirects, the target and cleanup. Its Markdown catalog is interpreted by the host. | Attach each positive and negative path and cleanup result to an assertion. Record the exact artifact, role, environment and configuration covered. Run critical counterexamples only with isolated disposable data and permission. | RUN-04/05/06. Use a wrong target, a required row with no run, a failed cleanup, and a known-bad fixture that survives. None can support the affected claim. |
| R17, R18, R19, R27, R28, R32 | The journey catalog can persist. There is no general evidence store, project-instance binding, memory transfer or recovery protocol. | Add strict versioned records, immutable history, atomic revision checks, bounded retention, memory-only handoff, migration and a separately authorized purge. Reusing a path cannot transfer project history. | STATE-01 through STATE-06 and SEC-03/07. Interrupt a write, race two writers, reopen the same path as another project, and resume with no disk access. Check mandates, secret exposure and evidence age. |
| R20, R21 | The readers parse JSON and use text filters. The light Codex path keeps the first window while the full reader updates it. Some calculations use timestamps and a single session window. | Use validated events and stream order. Associate the first eligible request with its compaction and model/window epoch. Keep active context, threshold scope, prefix, buffer and first input separate. | CTX-03 through CTX-07/09, TOK-12/17. Use spaced and malformed JSON, equal timestamps, changed windows and missing counters. The median of 80,000 and 120,000 must be 100,000. |
| R22, R41, R46 | Known model names have fixed relative rates. Unclassified cache writes default to a five-minute rate. The breakdown includes byte-based estimates. | Qualify provider, model, tier, date and cache lifetime before pricing. Preserve units, source and unknowns. Distinguish observations from estimates. Make no extra model call for measurement. | CTX-08/09, TOK-12 through TOK-14. Unknown cache lifetime with 100 written tokens keeps the count while leaving the price unknown. Avoid counting a cache subset twice. |
| R23, R24 | An explicit transcript report can enumerate and read peer sessions. The hook starts its read deadline after input, with periodic line checks. | Default to one selected session, require an explicit history or bridge grant, enforce a deadline from process entry, and qualify the actual recipient and delivery time per host. | CTX-01/06/10 through CTX-14. Observe zero peer opens in default mode. Test revoked grants, blocked input, a long first line, duplicate events and the first eligible request. |
| R30, R31, R35, R36 | There are two independently installable plugins, manifests, privacy notices, an MIT license, a Codex skill generator and static control checks. The generator writes to output paths in place. The result checker searches grader evidence for the expected text. | Generate four self-contained product/host packages with one discovery path each. Check the actual answer, expected grader set and fixture/run identity. Add reproducible release inputs, support records and maintenance docs. | BENCH-03, HOST-03/07 and SEC-10. Reject a mismatched answer or missing score. Exercise both file/directory transitions, interrupted build and recovery. Install and remove each product separately on both hosts. |
| R42, R43, R44, R45 | Text skills and domain references carry the guidance. Byte limits cover the policy and skill descriptions. There is no authoritative record versus model-view protocol. | Send complete selected rule units and bounded views of local records. Track transfer separately from current visibility. Restore obligations after compaction or loss of state, including in memory-only mode. | TOK-02 through TOK-11 and TOK-16 through TOK-20. Change the epoch, policy or task, exceed a budget, and resume in another process. Required rules and gaps must remain recoverable. |
| R34, R47, R48 | Static size checks and historical eval summaries exist. They provide no current end-to-end savings measurement. | Measure all attempts, including retries and failed tasks, across A0 host alone, A1 published plugins, A2 frozen conformance reference and A3 new design. Compare quality, total cost per correct task, time and user effort separately on each host. | BENCH-01/02, TOK-15 and section 21. The failed expensive attempt must remain in the numerator. Require the separate host and user-study results before claiming benefit. |

## Reproduced on Windows

Node v24.15.0, published baseline, synthetic inputs only for the arithmetic probes.

| Check | Observation |
| --- | --- |
| Context regression suite | 22/22 passed |
| Codex build regression suite | 7/7 passed |
| Size regression suite | 8/8 passed |
| Codex generated parity | 30 main files and one Context file matched |
| Static controls and language gate | Two control definitions matched. The language and byte checks passed over 184 files |
| Claude directory validation | Both plugin directories passed strict validation |
| Median probe | Current result 80,000. Required result 100,000 |
| Cache write probe | Current result 125 input-equivalent units for 100 written tokens with unknown lifetime. Required result unknown |

These two mismatches are observed even when every existing unit suite passes. They are useful first regression fixtures. The Windows run above did not reproduce the report's build interruption or negative-control counterexamples. The source paths below explain why those tests matter.

## Source anchors and outstanding evidence

- Main behavior and scope: [README](../README.md), [policy](../skills/policy/SKILL.md), [audit steps](../skills/audit/SKILL.md), [trigger matrix](../skills/audit/references/index.md), [JOB-05](../skills/audit/references/job.md), [E2E gate](../skills/e2e/SKILL.md).
- Context: [report and source selection](../epti-context/scripts/context-watch.mjs), [event readers](../epti-context/scripts/lib/readers.mjs), [arithmetic](../epti-context/scripts/lib/numbers.mjs), [analysis](../epti-context/scripts/lib/analysis.mjs).
- Distribution and evaluation: [build](../scripts/build-codex.mjs), [control checker](../scripts/check-controls.mjs), [change history](../CHANGELOG.md).
- Live model behavior, actual host permission decisions, real compaction delivery, the four-arm benchmark and the user study are `not_run`. Directory validation and local tests do not qualify a host or establish real task savings.
