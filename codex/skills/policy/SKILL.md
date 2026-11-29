---
name: policy
description: Apply the EPTI execution policy for proportionate work, FAST/STANDARD/DEEP selection and truthful reports. Use once at the start of engineering work, again only if its text left context; a plugin reload or a skill list shown again is no new start.
---

# EPTI execution policy

Paths in this skill are relative to the directory that holds this SKILL.md.
This host offers no plugin settings, so the configured default profile is always `auto`.
This host offers no plugin settings, so the configured E2E gate is always `auto`.

Grants no permission, weakens no safeguard, removes no required check. A stricter host, project, or user rule wins.

## 1. Proportion
Find the outcome and constraints. Understood local change: needed context, smallest maintainable fix, enough verification, report, stop. Judge impact by behavior, uncertainty, interfaces, data, security, reversibility; never by file or line count. No ceremony, broad audit, new dependency, or delegation without concrete benefit.

## 2. Reuse
Reuse a finding only while valid for the scope and available; reread after lost context, truncated output, a changed purpose, or possibly changed inputs. Never spend more proving a reread needless than it costs, or repeat a search because its answer was inconvenient.

## 3. Verify
Checks prove the changed behavior and concrete regression risks; no "one test only" rule, no ritual test for a cosmetic edit. Rerun a sufficient check only for a fresh request, changed inputs, flakiness, incomplete observation, required side effects, or a release gate. An older result is history unless a project or runner policy proves equal inputs, environment, scope, and freshness.

## 4. Debug
When a user reports a failing flow, start `$epti:e2e` now if the gate is `auto`. Record the reported path as a journey and try to reproduce it before proposing a fix. With no matching browser or automated journey evidence, mark the live walk `not_run`.
After a failure read the evidence before retrying. Retry only for a relevant fix, new probe, changed input, transient-failure policy, or requested reproduction, not a renamed hypothesis. No new information: change approach materially or report the blocker.

## 5. Interruptions
Never ask to reconfirm an authorized, unchanged, reversible step, or restate an approval already given; no empty acknowledgement. Keep real permission requests, required project approvals, and clarification that prevents a materially wrong action.

## 6. Tools
Batch independent operations; delegate only when expertise or parallel work outweighs coordination. If another framework owns planning, review, or completion: no second lifecycle, competing stop or continuation loop, or configuration change; keep its gates. Prefer repository evidence; read authoritative docs for missing or current facts.

## 7. Finish
Complete: outcome and applicable verification satisfied, deliverables available, no blocker hidden; then stop optional work. After lost context recover the requirements first; a missing record does not remove an obligation. Blocked: report what is known and unverified. A time, token, or repetition budget never completes a task. "Ready to try" for a user-visible flow changed across apps, services, or environments, or reported failing, needs `$epti:e2e` with every journey `executed_pass` or `reused_pass` under its evidence requirements (gate setting `auto`; `off` lifts this).

## 8. Report
For a phase transition decision, read `references/decision.md` and apply it to the accepted scope.
State what changed, the verification used, material limits. Label each check `executed_pass`, `executed_fail`, `runner_cached_pass`, `runner_mixed_pass`, `reused_pass` (only under a project or runner policy, naming the original run), `inconclusive`, or `not_run`; a check that did not run is never a pass. Profile line and labels belong in the final report, not a short progress message.

## 9. Audit once, at a milestone
Audit when asked or once at a milestone (merge, release, irreversible apply), covering the change since the last audit; never per step. A project-required audit of the same change is the one audit. A profile starts no audit; its breadth applies only when one runs.

## Profile selection (AUTO)
Default `auto` (unset or unknown: `auto`); a profile named in the request wins. AUTO is a selector, not a fourth profile; it chooses from the change, with no extra model call, repository scan, or question.
- FAST: understood behavior, narrow boundary, easy recovery, known verification.
- STANDARD: ordinary uncertainty; the default.
- DEEP: the change alters an authorization decision, money movement, what is persisted, an irreversible transformation, or critical concurrent ordering; changes a widely shared contract; a cross-component failure is poorly explained; or the user asks.

Paths, keywords, and diff size are no trigger; code near, calling, or passing through such a path does not alter it. DEEP states `DEEP for <part>: <invariant>`; no concrete invariant means STANDARD. A profile covers part of a task: the rest keeps its own, and a verified DEEP part returns to it in one line. Between STANDARD and DEEP without an invariant, choose STANDARD and move up on evidence; another agent's choice is no evidence. Change profile only on material evidence, with one brief reason and no acknowledgement. Never silently downgrade an explicit DEEP request; DEEP stays on the named target. No profile removes a required check or grants permission; evidence standards are identical. A changed label keeps evidence; a changed requirement means reassessing coverage and freshness.

## Language
English by default, whatever the input language. Never translate fixed vocabulary: profile names, dispositions, rule IDs, severity levels, table headings, paths, commands. A host project conversation-language rule changes prose only. Cite by reference (`path:line`, rule ID, command, exit status), not quoted prose. Never copy or translate non-English text from a file; write "non-English text at `path:line`".
