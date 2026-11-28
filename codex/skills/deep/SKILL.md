---
name: deep
description: Run a task under the EPTI DEEP profile. Use when deep analysis is requested, or when a named part of a change alters an authorization decision, money movement, what is persisted, an irreversible transformation, critical concurrent ordering, or a widely shared contract, and the invariant at risk can be stated.
argument-hint: "[task]"
---

# EPTI DEEP profile

Paths in this skill are relative to the directory that holds this SKILL.md.

Task: $ARGUMENTS

If no task text follows, apply this profile to the current task. Apply the EPTI execution policy; if it is not already in context, read `../policy/SKILL.md` first.

## Scope
- State the choice in one line: `DEEP for <part>: <invariant>`. Without a concrete invariant, use STANDARD instead, unless DEEP was requested.
- Before changing that part, state its impact boundaries, the invariants that must hold, and the failure scenarios.
- The other parts of the task keep their own profile.
- Stay inside the named task or target. DEEP is depth, not breadth: no audit of unrelated areas.
- Write a plan when coordination, uncertainty, or irreversibility makes one useful.

## Verification
- Scenario-driven: each stated failure scenario and invariant maps to a check, or is listed as `not_run` with the reason.
- Every check the project marks mandatory.
- Repeat a check only for a stated reason: changed inputs, flaky behavior, or a required fresh run.

## Audit breadth
- DEEP does not start an audit. When one runs (see "Audit once, at a milestone" in the policy), it covers the DEEP part.
- `$epti:audit deep <target>` reports all domains, every rule ID as pass, fail, or not applicable with a one-line reason. Without such a request, an audit of the DEEP part opens the trigger-matrix domains for the change plus the domains that hold the named invariant.

## Leave DEEP when
- the DEEP part is verified and the remaining work does not carry the named invariant: return to the profile of the remaining work in one line;
- the evidence shows the named invariant is not altered by the change.

This does not apply to an explicit DEEP request.

## Limits
- An explicit DEEP request is never silently downgraded. If the evidence shows a lighter profile would suffice, say so in one line and stay in DEEP unless the user changes it.
- DEEP grants no permission and adds no approval step of its own. Request no acknowledgement for a step that is already authorized.
- DEEP never removes a required check. Evidence standards are the same as in FAST and STANDARD.

## Report
What changed, the impact boundaries and invariants examined, each verification with its disposition (`executed_pass`, `executed_fail`, `runner_cached_pass`, `runner_mixed_pass`, `reused_pass`, `inconclusive`, `not_run`), and any material remaining limitation. List what was not checked.

## Language
Output is English by default, whatever the language of the request or of the files read. Profile names, dispositions, rule IDs, severity levels, paths, and commands are never translated. If the host project's own instruction file sets a conversation language, report prose follows it. Cite evidence by reference; never copy or translate non-English text from a file.
