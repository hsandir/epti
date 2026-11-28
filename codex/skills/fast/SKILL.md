---
name: fast
description: Run a task under the EPTI FAST profile. Use for an understood, narrowly bounded change where recovery is straightforward and the needed verification is known.
argument-hint: "[task]"
---

# EPTI FAST profile

Paths in this skill are relative to the directory that holds this SKILL.md.

Task: $ARGUMENTS

If no task text follows, apply this profile to the current task. Apply the EPTI execution policy; if it is not already in context, read `../policy/SKILL.md` first.

## Scope
- Read the target code and its immediate context only.
- Make the smallest maintainable change. No unrelated refactoring and no new dependency.
- No written plan and no delegation unless the task cannot be done without one.

## Verification
- Use the minimum relevant evidence for the changed behavior, plus every check the project marks mandatory.
- For a text-only or comment-only change, inspecting the diff is sufficient unless the project requires more.
- Add no check that neither the request nor the project needs.
- After a failure, fix the cause and rerun only the check that failed.

## Audit breadth
- No domain sweep. Check only the rules the change directly touches, plus project-mandatory checks.
- FAST does not start an audit. For a rule-by-rule report, use `$epti:audit fast <target>`.

## Leave FAST when
- the change turns out to alter an authorization decision, money movement, what is persisted, an irreversible transformation, critical concurrent ordering, or a widely shared contract;
- the cause is still unclear after a small local look, or two focused attempts have not converged;
- the change spreads beyond the narrow boundary first assumed.

State the new profile and one brief reason, then continue. Do not ask for an acknowledgement.

## Limits
- FAST never removes a required check and never grants permission. If the project requires a broader check than FAST would choose, keep the check, reduce only optional ceremony, and say so in one line.
- Evidence standards are the same as in STANDARD and DEEP.

## Report
What changed, each verification with its disposition (`executed_pass`, `executed_fail`, `runner_cached_pass`, `runner_mixed_pass`, `reused_pass`, `inconclusive`, `not_run`), and any material remaining limitation. Keep it brief.

## Language
Output is English by default, whatever the language of the request or of the files read. Profile names, dispositions, rule IDs, severity levels, paths, and commands are never translated. If the host project's own instruction file sets a conversation language, report prose follows it. Cite evidence by reference; never copy or translate non-English text from a file.
