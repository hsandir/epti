---
name: standard
description: Run a task under the EPTI STANDARD profile. Use for ordinary changes that touch related components, where affected interfaces, dependencies, and existing tests need a targeted look.
argument-hint: "[task]"
---

# EPTI STANDARD profile

Paths in this skill are relative to the directory that holds this SKILL.md.

Task: $ARGUMENTS

If no task text follows, apply this profile to the current task. Apply the EPTI execution policy; if it is not already in context, read `../policy/SKILL.md` first.

## Scope
- Read the target, the interfaces it affects, its dependencies, and the relevant existing tests.
- Keep the change limited to the requested outcome. No unrelated refactoring.
- Write a short plan only when coordination, uncertainty, or irreversibility makes one useful.

## Verification
- Targeted behavior checks for what changed, and regression checks for the concrete risks at affected interfaces.
- Every check the project marks mandatory.
- Do not rerun a sufficient check for reassurance.

## Audit breadth
- The trigger-matrix domains for the change types involved, with every rule ID in those domains reported explicitly.
- STANDARD does not start an audit. For a rule-by-rule report, use `$epti:audit standard <target>`.

## Change profile when
- Move a part of the task to DEEP when it alters an authorization decision, money movement, what is persisted, an irreversible transformation, critical concurrent ordering, or a widely shared contract and the invariant at risk can be named, or when a cross-component failure is poorly explained. The rest stays in STANDARD.
- Move to FAST when the work proves to be understood and narrowly bounded, with known verification.

State the new profile and one brief reason, then continue. Do not ask for an acknowledgement. A changed label alone does not invalidate evidence already gathered.

## Limits
- STANDARD never removes a required check and never grants permission.
- Evidence standards are the same as in FAST and DEEP.

## Report
What changed, each verification with its disposition (`executed_pass`, `executed_fail`, `runner_cached_pass`, `runner_mixed_pass`, `reused_pass`, `inconclusive`, `not_run`), and any material remaining limitation.

## Language
Output is English by default, whatever the language of the request or of the files read. Profile names, dispositions, rule IDs, severity levels, paths, and commands are never translated. If the host project's own instruction file sets a conversation language, report prose follows it. Cite evidence by reference; never copy or translate non-English text from a file.
