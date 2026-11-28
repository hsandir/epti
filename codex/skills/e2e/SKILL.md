---
name: e2e
description: EPTI delivery gate that answers "may the user try this flow?". Use before saying a user-visible flow changed across apps, services, or environments is ready, when the user reports a flow failing, or on request.
argument-hint: "<flow>"
---

# EPTI E2E delivery gate

Paths in this skill are relative to the directory that holds this SKILL.md.
This host offers no plugin settings, so the configured E2E gate is always `auto`.

Flow: $ARGUMENTS

This gate answers one question: may I tell the user to try this flow? It is not a profile, grants no permission, and removes no required check. Apply the EPTI execution policy; if it is not already in context, read `../policy/SKILL.md` first.

## When it runs
- Gate setting: `auto`; an unset or unknown value means `auto`. An explicit `$epti:e2e` request always runs.
- With `auto`, start it without asking when a user-visible flow changes and the change touches more than one app, service, or environment; when the user reports a failure in a flow; or before telling the user to try a flow.
- Not for a small local change, such as a text or style fix in one file of one app.
- With `off`, it runs only on an explicit request.
- When it starts, write one line and no other notice: `E2E gate: <flow>, <n> journeys`.

## Steps
1. Journey catalog. Read `.epti/journeys/<flow>.md` in the project root; create it when missing and extend it when present, so the next release runs the same catalog. Drop a journey only with a stated reason. For each journey: the entry point, the path, the failure states, and the expected screen at each step.
2. Precondition probe. For each path, the data, settings, environment variable names (never values), and deployed version it needs, checked read-only on the target environment. A precondition that cannot be read is `inconclusive`.
3. Link map. Every link and redirect in the flow, with where it must go and where it goes. A wrong target fails the journey.
4. Live walk. Walk the journey with the host browser or a trusted automated end-to-end test. Check the target environment, build or commit, inputs, redirects and final user-visible outcome against the catalog. Cite the run and its assertions. Without matching evidence the walk is `not_run`.
5. Decision table: one row per journey, with one disposition label from section 8 of the policy.

## Rules
- A row is `executed_pass` only when its preconditions, links, and live walk all passed. A previous automated run can supply `reused_pass` only under a project reuse policy that establishes the same artifact, environment, journey, assertions and freshness. Cite the policy and run. Only these two dispositions support "ready".
- On a reported failure, start the gate in the first response. Use the reported path as the first journey and try to reproduce it before any fix. If the user asks for no file writes, keep the journey in the response. If no matching live run or reusable evidence is available, report the live walk as `not_run` and the answer as "not ready".
- Keep production and unverified environments read-only. For a journey that writes, verify an explicitly authorized isolated test environment, disposable test records and a cleanup procedure before execution. Verify cleanup. A cleanup failure marks the journey executed_fail. Never change settings or deploy to make a journey pass.
- Passing unit or build checks do not stand in for the live walk.

## Output
```
E2E gate: <flow> | target: <environment> | catalog: .epti/journeys/<flow>.md (<created|extended|reused>)
| Journey | Preconditions | Links | Live walk | Disposition |
| --- | --- | --- | --- | --- |
| <journey> | <result and evidence> | <result and evidence> | <run reference and result, or not_run and why> | <label> |
Answer: <ready | not ready: what remains>
```

## Language
Output is English by default, whatever the language of the request or of the files read. Dispositions, table headings, paths, and commands are never translated. If the host project's own instruction file sets a conversation language, report prose follows it. Cite evidence by reference; never copy or translate non-English text from a file or a screen.
