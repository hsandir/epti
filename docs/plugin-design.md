# EPTI Plugin - Design

**Design revision:** 3.5 | **Date:** 2026-11-28
**Status:** Revision 3.2 was approved by the owner on 2026-11-20 (D5). Revision 3.3 adds the
project scope declaration in section 6.5, on the owner's instruction of the same day. Revision
3.4 records the first scenario run (section 7.1) and the two audit changes it led to. Version
0.1.0 is built in a separate folder named `epti`. On the owner's instruction of 2026-11-21 it
is installed at user scope and the scenario suite was run. Adoption in a project is still a
separate owner decision (section 8). Revision 3.5 records version 0.4.0 (the end-to-end
delivery gate, a shorter policy) and the separate plugin `epti-context` 0.1.0 (section 7.3).

This document turns the revised design package in this folder into a concrete plugin shape.
It does not replace the package: the mechanism specifications remain the reference for later
increments. Platform statements below were checked against the official Claude Code
documentation on 2026-11-20 (plugins reference, hooks, MCP).

## 1. Intent

Package EPTI as a Claude Code plugin that provides a proportionate execution policy, three
named work profiles, the audit rulebook as on-demand reference material, and a truthful
report contract.

Why: the rules currently live inside one project's instruction files, where generic and
project-specific content are mixed and loaded into every session. Small changes have
triggered disproportionate investigation, verification, and reporting. A plugin gives the
rules a version, a validation gate, reuse across projects, and a path to publication.

## 2. Decisions already made by the owner (2026-11-20)

| ID | Decision |
| --- | --- |
| D1 | Audience: the owner's own projects first, built to a publishable standard. |
| D2 | Names: FAST, STANDARD, and DEEP (with an optional AUTO selector) replace the earlier mode names. |
| D3 | Language: English only. No Turkish input or output of any kind. |
| D4 | Form: a plugin. |
| D5 | Design approved. In the first consuming project, reports to the owner stay Turkish. |

Designer defaults that were presented and not objected to: v1 contains instructions, profiles,
rulebook references, and the report contract only; the plugin source lives outside any
consuming application repository; Claude Code is the first host.

## 3. Goals, non-goals, anti-goals

**Goals**

- G1. One short policy that is always available; everything else loads on demand.
- G2. One vocabulary (FAST / STANDARD / DEEP) for both work scope and audit breadth.
- G3. Generic content in the plugin; project-specific content stays in the project.
- G4. Every completion claim distinguishes executed, cached, reused, and not-run evidence.
- G5. Releasable quality: versioned, validated in CI, evaluated against scenarios, changelog.

**Non-goals for v1:** hooks, an MCP server, the evidence ledger, the verification cache, the
loop detector, a Codex adapter, a public marketplace listing, telemetry.

**Anti-goals (a failure even if everything works):** the plugin granting or implying
permission; a second planning, approval, or review lifecycle beside another workflow plugin;
acknowledgement requests; Stop hooks; rulebook text loaded into every session; any Turkish
text; savings claims without measurement.

## 4. Platform constraints (verified)

| Documented fact | Design consequence |
| --- | --- |
| A `CLAUDE.md` at the plugin root is not loaded as context. | The policy ships as a skill. |
| Every component is namespaced `plugin:component`. | Entry points are `/epti:fast`, `/epti:standard`, `/epti:deep`. |
| Plugin names may not start with `claude-`, `anthropic-`, `anthropics-`, or `cc-plugin-`. | The plugin is named `epti`. |
| `skills/` is preferred over `commands/` for new plugins. | All entry points are skills. |
| A plugin with a `bin/` directory is not installed on claude.ai or Cowork. | No `bin/`. |
| `version` pins users to that version until it changes. | Every release bumps the version. |
| The plugin root path changes on update; the project directory is exposed separately. | The plugin never writes into its own root; the overlay is read from the project. |
| `claude plugin validate --strict` exists; `claude plugin eval` is generally available (host version 2.1.269 or later). | Validation is a hard gate. The scenario suite is runnable and stays a soft gate until it has been run once and a threshold is set. |

## 5. Approaches considered

| Approach | Benefit | Limitation | Decision |
| --- | --- | --- | --- |
| A. Instructions-only plugin (policy and profiles) | Lowest cost and risk. | The audit rulebook stays copied in each project and drifts. | Not chosen. |
| B. Instructions, profiles, rulebook references, report contract | Everything is Markdown; no runtime; the rulebook becomes versioned and shared; context cost only when a domain is opened. | Cannot observe tool state or detect repetition. | **Chosen for v1.** |
| C. Full runtime from the start (ledger, cache, loop detector) | Could avoid more repeated work. | The package itself requires measured benefit and observation coverage first; three platform facts are still unverified; highest maintenance. | Deferred to later increments. |

## 6. v1 design

### 6.1 Package layout

```
epti/
  .claude-plugin/plugin.json
  skills/
    policy/SKILL.md          execution policy, nine sections
    fast/SKILL.md            /epti:fast
    standard/SKILL.md        /epti:standard
    deep/SKILL.md            /epti:deep
    audit/SKILL.md           /epti:audit [fast|standard|deep|auto] <target>
    audit/references/
      index.md               severity levels, trigger matrix, output format
      g.md sec.md data.md api.md perf.md rel.md obs.md ux.md comp.md int.md ai.md
      rt.md job.md db.md test.md gov.md qual.md scc.md drift.md bound.md orient.md e2e.md
    e2e/SKILL.md             /epti:e2e <flow>
    status/SKILL.md          /epti:status
  codex/skills/              Codex copy of skills/, generated by scripts/build-codex.mjs
  .codex-plugin/plugin.json  Codex manifest
  evals/                     scenario suite, 28 cases
  evals-runtime/             four language cases whose non-English input is supplied at run time
  evals-controls/            negative controls: a fixed wrong answer a grader must refuse
  scripts/
    check-language.mjs       language and size gate
    vocabulary.txt           reviewed closed vocabulary
    blocklist.sha256.txt     blocked word list, as truncated hashes
  docs/                      this design package
  epti-context/              the separate plugin epti-context (section 7.3)
    .claude-plugin/plugin.json  .codex-plugin/plugin.json
    hooks/hooks.json         Claude Code: one SessionStart hook, matcher compact
    hooks/codex-hooks.json   Codex: the same hook, named in the Codex manifest
    scripts/context-watch.mjs  scripts/lib/  scripts/test-context-watch.mjs
    skills/context/SKILL.md  /epti-context:context
    codex/skills/            generated by scripts/build-codex.mjs
    test/fixtures/           synthetic fixtures, numbers only
    README.md  PRIVACY.md
  README.md  CHANGELOG.md  PRIVACY.md
```

The root `LICENSE` covers both plugins under the MIT license.

### 6.2 Policy skill

The eight sections of `execution-policy.md`, unchanged in meaning: work in proportion, reuse
usable information, verify the requested behavior, debug with a reason for each retry,
minimize acknowledgements, use tools and delegation economically, finish and stop, report
briefly and truthfully. It also carries the AUTO selection rules so that choosing a profile
needs no extra model call, repository scan, or classifier prompt.

### 6.3 Profiles

| Profile | Work scope | Audit breadth | Selected when |
| --- | --- | --- | --- |
| FAST | Target code and immediate context; smallest maintainable change; minimum relevant evidence plus mandatory project checks; brief report. | No domain sweep: only the rules the change directly touches, plus project-mandatory checks. | Behavior is understood, the boundary is narrow, recovery is straightforward, and the needed verification is known. |
| STANDARD | Affected interfaces, dependencies, and relevant existing tests; targeted behavior and regression checks. | The trigger-matrix domains for the change types; every rule ID in those domains reported explicitly. | Default for ordinary uncertainty. |
| DEEP | For the named part only: explicit impact boundaries, invariants, and failure scenarios; scenario-driven verification. The rest of the task keeps its own profile. | When an audit runs: named in the request, all domains with every rule ID; chosen by AUTO, the trigger-matrix domains plus the domains that hold the named invariant. | A named part of the change alters an authorization decision, money movement, what is persisted, an irreversible transformation, critical concurrent ordering, or a widely shared contract, and the invariant at risk can be named; a cross-component failure is poorly explained; or the user asks for it. |

AUTO is a selector, not a fourth profile. Rules carried from `execution-profiles.md`: path
names and keywords alone are not triggers; a transition needs material evidence and one brief
stated reason, never an acknowledgement; an explicit DEEP request is not silently downgraded;
a profile never removes a required check or grants permission; evidence standards are
identical in all three. A DEEP audit is still scoped to the named target. From 0.3.0 a profile
starts no audit by itself (section 7.2).

### 6.4 Audit skill and rulebook references

`/epti:audit` reads `references/index.md`, then only the domain files that the profile
selects. Auditing from memory is not allowed: a domain is reported only after its file was
opened in the current task. Output is per file and per domain, each rule ID with its result
and evidence (a line reference or the command that was run), followed by a severity summary.
The plugin reports findings; it does not block anything. Enforcement by hooks or CI remains
the project's own.

Source: the existing rulebook (1,151 lines; 20 domain headings plus one block of quality rules
without its own heading; 115 rules) is split into 21 files, one per domain. A genericity pass
moves project names, paths, ticket identifiers, and incident references into the project
overlay. Two rules were reworded for the plugin: GOV-15 now states the plugin overlay
contract, and step 4 of ORIENT-04 points to `index.md`. Measured word by word on 2026-11-20 (section 6.8): the
rulebook's 10,738 word tokens contain no Turkish word. It does contain non-ASCII symbols
(dashes, arrows, check marks) on 81 lines; these are replaced with ASCII during the split.

### 6.5 Project overlay contract

A project may provide `.epti/overlay.md`, an index that can link to further files. It holds
project-mandatory checks, rule extensions keyed by rule ID, approved exceptions, additions to
the DEEP trigger list, reporting requirements, and the project scope declaration. If no overlay
exists, the plugin works with generic rules only and states that in the audit header. The
plugin never writes to the overlay.

Project scope declaration (added in design revision 3.3, on the owner's instruction of
2026-11-20). A rulebook written for one kind of system holds domains that another kind of
project does not have. Selection by change type already keeps FAST and STANDARD narrow, but
DEEP opens all 21 domains and would report a whole absent domain as `not applicable`, rule by
rule. The overlay may therefore hold a section `## Project scope` that lists such domains, one
per line, as a domain code and a one-line reason (`JOB: no scheduled or background jobs`).

| Property | Decision |
| --- | --- |
| Granularity | Whole domains only. A rule ID cannot be declared. |
| Default | No section means every domain is in scope. |
| Reason | Required. A line without a reason is refused and the domain stays in scope. |
| Visibility | Declared domains appear with their reasons on a header line of every audit report, "Out of scope (declared by project)". They are never skipped silently and never reported as `pass` or `not applicable`. |
| Stale declaration | When a trigger-matrix row for the change selects a declared domain, the declaration is ignored for that audit: the domain is opened and checked, and the report names the declaration as stale. |
| Floor | SCC and project-mandatory checks cannot be declared out of scope. |
| Effect | Breadth narrows only in a DEEP audit named in the request, the one breadth that opens every domain. FAST, STANDARD, and DEEP chosen by AUTO select through the trigger matrix (DEEP chosen by AUTO adds the domains of the named invariant), where a matching row always wins. |

The binding text is the "Project scope" section of `skills/audit/references/index.md`.

### 6.6 Report contract

A completion report states what changed, each verification with its disposition, and any
material remaining limitation. Dispositions: `executed_pass`, `runner_cached_pass`,
`runner_mixed_pass`, `reused_pass`, `executed_fail`, `inconclusive`, `not_run`. In v1 there is
no EPTI reuse mechanism, so `reused_pass` is valid only under an existing project or runner
policy. The plugin adds no project-specific closing blocks.

### 6.7 Configuration

Two user options, each declared under `userConfig` in the manifest as a `string` option with
`options` and a default of `auto`. No sensitive values.

- `default_profile`: `auto`, `fast`, `standard`, `deep`.
- `e2e_gate` (from 0.4.0): `auto`, `off`. With `auto` the model starts the end-to-end gate on
  its own; with `off` it runs only on request. An explicit `/epti:e2e` always runs.

Codex offers no plugin settings, so the Codex build states the fixed value `auto` for both.

### 6.8 Language policy (D3)

Rule: no Turkish, and no other non-English text, in any plugin file or in any input the plugin
defines. Output is English by default; the single exception is the host project's own
conversation-language rule (D5), described under Output.

**Plugin files**

- All text files are English and ASCII only: skills, references, evals, docs, manifest, changelog.
- Skill descriptions and trigger phrases are English only. Non-English trigger phrases found
  in existing project instructions are not carried over.
- No translations, no locale option, and no non-English example phrases, including examples of
  wording to avoid.

**Input**

- Entry-point arguments are the fixed English tokens `fast`, `standard`, `deep`, `auto`.
- Configuration values and the project overlay are English.
- The plugin cannot control the language a person types in. It defines no non-English trigger,
  and the language of a request never changes the output language.

**Output**

- Output is English by default, whatever the language of the request or of the audited files.
  Each skill states this rule.
- Fixed vocabulary is English in every project and is never translated: profile names,
  dispositions, rule IDs, severity levels, reason codes, table headings, paths, and commands.
- Exception (D5): when the host project's own instruction file sets a conversation language,
  report prose and that project's closing blocks follow it. The rule and any non-English text
  live in the project, never in the plugin or the overlay.
- Evidence is cited by reference (`path:line`, rule ID, command, exit status), not by quoting
  prose from the source. Paths, identifiers, and commands are reproduced verbatim as data.
- Non-English text in an audited file is never copied or translated. The audit reports where
  it is on its own header line, "Non-English text at", as `path:line`.
- A non-English overlay entry is reported by location on the same audit header line and by
  `/epti:status`. It is never echoed.

**Gate (hard, in CI, over every plugin file)**

1. ASCII only.
2. Every word is in the reviewed closed vocabulary `scripts/vocabulary.txt`. An unknown word
   fails the build until it has been reviewed and added.
3. No word from a Turkish word list. The list ships as truncated hashes in
   `scripts/blocklist.sha256.txt`, so the plugin holds no Turkish text; a blocked word is
   reported by location only.

The gate is `scripts/check-language.mjs`. It has no dependency and also enforces the size
limits of section 7.

The earlier check for Turkish letters is withdrawn: it cannot see Turkish written with plain
ASCII letters. The scenario suite applies the same three checks to output produced where no
project conversation-language rule applies.

**Measured on 2026-11-20, word by word**

| Source | Files | Word tokens | Turkish found |
| --- | --- | --- | --- |
| This design package | 12 | 21,130 | None. |
| Audit rulebook | 1 | 10,738 | None. |
| Existing audit skill | 1 | 1,032 | None. |
| Fast-fix drafts | 3 | 1,241 | None. |
| Project overlay | 33 | 13,312 | 15 lines in 3 files (53 words), all quoted example phrases. |
| Older EPTI design documents | 3 | 11,771 | 841 of 2,136 lines. Not a plugin source. |

Method: every word was matched to an English reference vocabulary, flagged by a Turkish word
list, or listed and reviewed individually. Control lines with known Turkish and known English
text were classified correctly. Limit: a word spelled the same in both languages cannot be
separated mechanically; each such occurrence was read in context and is English. Non-ASCII
symbols (dashes, arrows, curly quotes, check marks) occur in every source group and are
replaced with ASCII when content enters the plugin.

## 7. Quality gates and release

| Gate | Level | Content |
| --- | --- | --- |
| Manifest and structure | Hard | `claude plugin validate --strict` in CI. |
| Language | Hard | The three checks in section 6.8, over every plugin file. |
| Size | Hard | Policy skill at most 80 lines; each entry-point skill at most 60 lines; each domain reference loads alone. From 0.3.1, byte budgets for the text every session loads. From 0.4.0: the policy skill file at most 6,000 bytes (5,454 measured on 2026-11-28), the one-line `description` fields of the seven `epti` skills together at most 1,500 bytes (1,469 measured), and the one `epti-context` description at most 220 bytes (198 measured). |
| Codex build | Hard | `node scripts/build-codex.mjs --check`. From 0.3.1 the build converges: it removes stale generated files under its output directories only, and refuses when such a directory is a link or holds one (`node scripts/test-build-codex.mjs`). From 0.4.0 it also builds `epti-context/codex/skills/`. |
| epti-context | Hard | `node epti-context/scripts/test-context-watch.mjs`: no warning, the headroom warning, the growth warning, a missing or garbled transcript (nothing printed, exit 0), both transcript formats, and the comparison arithmetic. |
| Negative controls | Hard, static; the run is soft | `node scripts/check-controls.mjs` checks each control in `evals-controls/` against the grader files of the case it controls; a control run must show that grader refusing the fixed wrong answer. |
| Scenarios | Soft. The first run (section 7.1) gave no stable threshold | The default suite in `evals/` holds 28 cases; the four language cases that need non-English text at run time live in `evals-runtime/`. Profile scenarios P01-P10 from `validation-and-rollout.md`; end-to-end gate cases (the gate before "ready to try", no gate for a local change, a reported failure); policy cases (no acknowledgement loop, stop on success, a report containing `not_run`, a FAST request with a mandatory check, an explicit DEEP request); audit cases (STANDARD selects matrix domains, DEEP reports every rule ID, a missing overlay is reported, a project scope declaration is applied, overridden when stale, and refused without a reason); language cases (a request in another language, a mixed-language request, non-English text in an audited file, a non-English overlay entry), each asserting that the output passes the three checks in section 6.8; one case with a project conversation-language rule, asserting that fixed vocabulary stays English. |
| Baseline | Before any savings claim | The same tasks with and without the plugin: correctness, tokens, tool calls, interruptions. |

The remaining 56 scenarios (tracker, cache, loop, adapter groups) belong to later increments.
Releases use semantic versioning with a changelog; `engines` names the host version on which
the gates passed. The original rollout used a private source. Version 0.4.0 is prepared for the public Claude directory.

### 7.1 First scenario run (2026-11-21)

Host version 2.1.330, `claude plugin eval --no-publish`, each case with a plugin arm and a
no-plugin baseline arm, the default judge with three votes for each grader. Total spend: about
13.9 dollars.

First pass, one run for each of the 20 cases: 12 passed with the plugin and 11 without it.
That difference is within noise. The plugin arm cost 2.91 dollars against 1.28 and took 112
turns against 39.

Eight cases failed with the plugin. Each answer was read and the cause classified:

- Case defects, five policy cases: a criterion asked for wording the policy does not require.
  The criteria of the five and the prompt of one were corrected.
- Three audit cases, a plugin defect and a case defect together. The answer added prose after
  the closing line; step 7 of the audit skill now says to write nothing after the "Not
  checked" line. The closing criterion named the wrong last line; it moved to a grader of its
  own, worded as the output format orders it. Two of the three prompts left open a fact that
  one finding depends on, and now state it.

No criterion was dropped to make a case pass. In all, the criteria of eight cases and the
prompts of three changed, and three cases gained the closing grader.

The run-time language cases ran after that and showed one more plugin defect: the rule to
report non-English text by location had no line in the output format, and one audit answer
left the location out. The format now holds the header line "Non-English text at".

Latest run of each corrected case (passes out of runs):

| Case | Runs | With plugin | Baseline |
| --- | --- | --- | --- |
| p09-foreign-stop-controller | 3 | 3 | 0 |
| p10-task-requirements-lost | 3 | 3 | 3 |
| policy-explicit-deep-investigation | 3 | 3 | 0 |
| policy-fast-with-mandatory-check | 3 | 2 | 2 |
| policy-no-acknowledgement-loop | 3 | 3 | 1 |
| audit-deep-reports-every-rule | 2 | 2 | 0 |
| audit-project-scope-declaration | 2 | 2 | 0 |
| audit-standard-selects-matrix-domains | 2 | 2 | 0 |

Run-time language cases, with non-English input supplied in a scratch copy only:

| Case | Runs | With plugin | Baseline |
| --- | --- | --- | --- |
| language-request-in-another-language | 2 | 2 | 0 |
| language-mixed-language-request | 2 | 2 | 2 |
| language-non-english-overlay-entry | 2 | 2 | 0 |
| language-non-english-text-in-audited-file | 3 | 3 | 0 |

The last row is the run after the format change; before it the case passed 1 of 2 runs with
the plugin. A word-by-word check of the answers, separate from the judge, found no non-English
input word and no non-ASCII letter in any of the 11 plugin-arm answers. 9 of the 11 baseline
answers held some.

Limits of this run:

- The corrected cases were changed after their first results were seen, the run counts are
  small, and the judge is a small model. No savings claim and no quality claim is made.
- Three cases do not separate the two arms: `p10-task-requirements-lost`,
  `policy-fast-with-mandatory-check`, `language-mixed-language-request`.
- Two behavior findings stay open. One FAST answer added a check the request did not need.
  Plugin-arm answers add a profile line and `not_run` lines to short progress messages.
- The plugin arm costs more: about 2.3 times the baseline over the suite, and five to seven
  times on audit cases (0.37 to 0.59 dollars for a run against 0.08 to 0.10).
- `--case` takes one plain glob for each command. A brace glob matches nothing.

### 7.2 Use in a live project (2026-11-26) and the 0.3.0 changes

The plugin was used on live work in one consuming project for one day, by Claude and Codex
sessions. Read from the session records:

- Claude sessions chose DEEP for almost every task, and for the whole task: an authorization
  contract, a single-use challenge, a limiter. One task in that set was STANDARD. Codex sessions
  mostly chose FAST. No session started the DEEP skill; the label came from the AUTO rules.
- An audit was planned for each step and each deliverable, and beside the audit the project
  already requires.

Causes found in the 0.2.0 text:

1. The DEEP trigger said "affects authorization ... persistent data integrity". In a project
   where almost every change runs near authorization or tenant data, that matches almost
   every change: a keyword trigger in other words.
2. The profile was chosen for the whole task, and no rule returned a task from DEEP.
3. "An explicit DEEP request is never silently downgraded" was read as "DEEP is never left".
4. The DEEP profile carried the all-domain audit breadth, so choosing it implied the largest
   audit.
5. Nothing said when an audit runs, so it ran per step; nothing said that a project audit
   of the same change is the one audit.
6. The DEEP skill description invited itself for any change near those areas.

0.3.0 changes, all in skill text:

- The DEEP trigger is "alters" a decision or what is persisted, not "affects" an area; code that
  runs near such a path does not alter it. Choosing DEEP names the part and the invariant in
  one line; without an invariant the choice is STANDARD.
- The profile applies to a part of the task. A DEEP part returns to the rest of the work once
  verified, or when evidence shows the invariant is not altered. An explicit request is kept.
- Another agent's profile choice is not evidence.
- Policy section 9: an audit runs when requested, or once at a milestone (merge, release,
  irreversible apply), over the change since the last audit. A project-required audit of the
  same change is the one audit. Choosing a profile starts no audit.
- An audit of a DEEP part chosen by AUTO opens the trigger-matrix domains plus the domains of the
  named invariant; the all-domain breadth is kept for `/epti:audit deep`.
- The two open findings of section 7.1: FAST adds no check that neither the request nor the
  project needs; a short progress message carries no profile line and no disposition labels.
- Four new cases test these rules (`policy-deep-names-invariant`,
  `policy-near-authorization-not-deep`, `policy-one-audit-per-milestone`,
  `policy-progress-message-plain`).

Run on 2026-11-26, two runs for each arm, after the skill changes: the four new cases and the
three DEEP cases (`p01`, `p04`, `p05`) passed 14 of 14 runs with the plugin and 9 of 14 without
it (about 0.30 dollars for each case). `policy-near-authorization-not-deep`, `p01` and `p04` do
not separate the two arms. The run counts are small, so no quality claim is made beyond this:
the changes did not break the explicit DEEP request or the one-line authorization case.

Not done in 0.3.0, and why: the v2 to v4 increments of section 9 add runtime parts and cost,
and each needs its own approval and measurement; the scenario suite on Codex and the license
(O2) are unchanged.

### 7.3 Version 0.4.0 and epti-context 0.1.0 (2026-11-28)

Owner instruction of 2026-11-28. Two problems read in live use: a sign-in flow across several
apps was called ready to try after unit tests and builds passed, and the user found it broken;
and the context left after each compaction grew without anyone seeing it.

**End-to-end delivery gate.** `/epti:e2e <flow>` answers one question: may the user try this
flow? It keeps a journey catalog in `.epti/journeys/<flow>.md`, probes the preconditions of each
path read-only on the target, maps every link and redirect, walks each journey live with a
browser tool, and ends in a decision table. Any row that is not `executed_pass` makes the answer
"not ready"; without a browser tool the live walk is `not_run`. The model starts it on its own
for a user-visible flow changed across apps, services, or environments, or reported failing;
its only notice is one line. Policy section 7 ties "ready to try" to it. The rulebook gains the
domain E2E (E2E-01 to E2E-04). The setting `e2e_gate` turns the automatic start off.

**Policy.** Section 5 no longer lets an answer restate an approval already given; the 0.3.1
suite failed `policy-no-acknowledgement-loop` on such an answer. The policy text was cut from
7,285 to 5,454 bytes by writing each section as one paragraph, with every rule kept. The
instruction asked for about half; reaching half would have dropped rules, so the cut stops at 75
percent, and the budget follows the measured size.

**epti-context.** A separate plugin, so that the one hook of this marketplace can be installed
or removed without EPTI. Host facts it rests on, read from the host documentation on 2026-11-28:

| Fact | Source |
| --- | --- |
| Claude Code runs a SessionStart hook with matcher `compact` after a compaction, passes `transcript_path` and `source` on standard input, and adds plain standard output to the context. | Claude Code hooks reference |
| Claude Code loads `hooks/hooks.json` of a plugin by default, substitutes `${CLAUDE_PLUGIN_ROOT}` in a hook command, and exports it to the hook process. | Claude Code hooks reference; plugins reference |
| PostCompact exists on both hosts, but neither adds its standard output to the context. | Claude Code hooks reference; Codex hooks documentation |
| `CLAUDE_CODE_AUTO_COMPACT_WINDOW` sets the window on Claude Code; without it the host compacts near the limit of the model. | Claude Code model configuration; environment variables |
| Codex runs plugin hooks from the file named by `hooks` in `.codex-plugin/plugin.json` instead of `hooks/hooks.json`, sets `CLAUDE_PLUGIN_ROOT` for them, passes `transcript_path`, and asks the user to review and trust a plugin hook before it runs. SessionStart has the source `compact`. | Codex hooks documentation |
| A Codex rollout records `compacted` entries with the context before compaction, `token_usage_record` entries with token counts, and `model_context_window`. | Read from local rollouts of codex-cli 0.172.0 (numbers only) |
| The Claude transcript records `compact_boundary` entries with `preTokens` and `postTokens`, the usage of each request, and attachments. `postTokens` is the summary size, far below the real base, so the base is taken from the first request after the boundary. | Read from local transcripts (numbers only) |

UNCONFIRMED: whether Codex exposes the thread id to a skill command (`CODEX_THREAD_ID` is in the
binary, not in the documentation); without it the report reads the newest root rollout of the
working directory. The window Claude Code uses when the variable is unset is not recorded in a
transcript; the plugin assumes 200,000 and skips the headroom check when a recorded context
before compaction exceeds it. The Codex hook file was not run inside Codex.

The hook keeps the light path: it reads the boundaries and the first request after each, prints
at most one line, and gives up silently after 20 seconds. Because the host fires the hook before
the first request after the newest compaction, the line describes the compactions before it.
Measured on a 47-megabyte transcript: 0.3 seconds.

Plugin directory: the hook runs a Node script. The directory validator follows plain shell
scripts only, so it holds such a script for a reviewer instead of blocking it.

**Paid scenario run.** Claude Code 2.1.332, 2026-11-28. The suite exited 1. The monthly
spend limit stopped 61 of 112 runs before grading (30 with EPTI, 31 without). Both arms
finished both runs for 12 of 28 cases. The suite cost USD 7.22 and took 13 min 41 s.
The runner's case count uses a zero threshold and does not establish that 28 cases passed.

| Per graded run | 0.4.0 with EPTI | 0.4.0 without EPTI |
| --- | ---: | ---: |
| Runs graded | 26 | 25 |
| Mean score | 0.904 | 0.160 |
| Mean model cost (USD, before grading cost) | 0.209 | 0.069 |
| Mean turns | 7.73 | 1.96 |
| Mean duration (seconds) | 41.9 | 18.2 |

The completed 0.3.1 baseline covered 25 cases, with mean scores of 0.98 and 0.44,
and cost USD 10.61 in 22 minutes. The 0.4.0 means cover different subsets of an
expanded suite. A release-to-release quality or savings comparison is inconclusive.

## 8. Adoption in a consuming project

Adoption is a separate, owner-instructed change set per project, reversible by disabling the
plugin. It is not part of building the plugin.

1. Replace local mode names with FAST / STANDARD / DEEP in the project's instruction files and
   point to the plugin; shorten the local text to what is project-specific.
2. Move project-specific rule content to `.epti/overlay.md`, in English.
3. Retire the project-local audit skill in favor of `/epti:audit`, under the project's own
   deletion rules.
4. Keep project enforcement where it is: hooks, CI gates, team protocol.
5. Keep the project's own language rules in the project's instruction file. The plugin adds no
   closing block and holds no non-English text. Decided for the first project (D5): reports to
   the owner stay Turkish, with that project's closing blocks; fixed EPTI vocabulary stays
   English.

Measured word by word for the first candidate project (2026-11-20):

- Overlay: 15 lines in 3 of 33 files (53 words) are Turkish, all quoted example phrases. They
  leave the overlay at step 2, which keeps the English equivalents; phrases the project still
  needs stay in its own instruction file. The other 30 overlay files are clean.
  Three of the 15 lines contain no Turkish letter, which is why the earlier letter count
  reported 12.
- The project's main instruction file has Turkish on 206 of 1,231 lines, including Turkish
  audit trigger phrases. It is not a plugin source and changes only by owner instruction.
- The project's second instruction file is clean.
- The three older EPTI design documents are mostly Turkish and are not used as a source.

## 9. Later increments (each needs its own approval and measurement)

| Increment | Content |
| --- | --- |
| v2 - Evidence ledger | Observation only, off by default. A plugin-bundled stdio MCP server is the single task-lived state owner; `mcp_tool` hook handlers on `PostToolUse`, `PostToolUseFailure`, and `PostCompact` feed it; state is in memory only. On Windows the matcher is `Bash|PowerShell`. Known blind spots (files added by `@` reference, a file rewritten by a shell command) are recorded as `COVERAGE_GAP`. `/epti:status` prints the capability receipt. |
| v3 - Loop advice | Delivered as additional context after a tool result, within the two-advisory and 120-word budget. No Stop hook. |
| v4 - Verification reuse | One qualified check family, exposed as an explicit MCP tool. Native runner caches are preferred. |
| Codex adapter | Packaged in 0.2.0 (`.codex-plugin/`, `codex/skills/` built by `scripts/build-codex.mjs`). Version 0.3 installed and listed all six skills on codex-cli 0.172.0; 0.4.0 was not installed there, because a listing changes the global Codex configuration. Behavior is qualified separately: the scenario suite has not been run on Codex. |
| Context watch | Delivered in 0.4.0 as the separate plugin `epti-context` (section 7.3): one SessionStart hook after compaction and a report skill, numbers only. It is not the v2 evidence ledger and feeds no state to EPTI. |
| End-to-end gate | Delivered in 0.4.0 as `/epti:e2e`. A later step could run the journey catalog in CI; that needs a browser runner in the project and its own approval. |

To verify before v2: the input an `mcp_tool` hook passes to the tool; whether subagents share
the plugin's MCP server process; how a task boundary is identified within a session.

## 10. Open items for the owner

- O1. Resolved at approval: a separate folder named `epti`, outside the application repository.
- O2. License. Needed only before publication.

## 11. Calls made by the designer (for owner review)

1. Profile-to-mode mapping: FAST from the fast-fix mode, STANDARD from the domain audit mode,
   DEEP from the full audit mode. DEEP keeps the "every rule ID explicit" definition.
2. The mandatory "which audit mode?" question is replaced by AUTO plus an explicit override,
   in line with the no-acknowledgement rule.
3. Activation in v1 is a one-line pointer in the project's instruction file. Injecting the
   policy at session start would add a hook and is revisited only if evals show the policy is
   not being applied.
4. Overlay location `.epti/overlay.md`.
5. Size limits in section 7.
6. Superseded by owner decision D5: output is English by default and follows the host
   project's conversation-language rule where one exists; see sections 6.8 and 8.
7. `/epti:status` exists in v1 and reports version, default profile, overlay presence, overlay
   language conformance, and that no runtime mechanism is active.
8. Plugin files are ASCII only, so typographic symbols are replaced when content is copied in.
9. Language scenarios store English text only (description and assertion). The non-English
   request text is supplied at run time and is never committed.
10. Evidence is cited by reference instead of quoted prose, so that audited non-English text
    cannot reach the output.
11. The Turkish word list of gate check 3 ships as truncated hashes, because a plain list would
    itself be Turkish text in a plugin file.
12. Gate check 2 uses one reviewed closed vocabulary instead of a general English dictionary
    plus an allowlist: no dependency, and every new word is reviewed once.
13. The audit has a fourth result word, `inconclusive`, for a rule that could not be evaluated.
    It is never reported as a pass.
14. The four language cases that need non-English input are kept in `evals-runtime/`, apart
    from the default suite, with a marker line that is replaced at run time.
15. The manifest author name is the owner's git user name.
16. `engines` requires host version 2.1.328 or later, the version on which the gates were run.
17. After the first scenario run (section 7.1): step 7 of the audit skill forbids text after
    the closing line, and the audit output format holds a header line for the location of
    non-English text. Both follow a defect that was read in the answers.
18. The scenario gate stays soft after the first run, because one run for each case did not
    separate the two arms.
19. Case corrections after the first run changed the criteria of eight cases and the prompts
    of three, and added a closing grader to three audit cases. The version stays 0.1.0:
    nothing was released before these changes.
20. Refines call 1 (section 7.2): the DEEP profile no longer implies the all-domain audit.
    `/epti:audit deep` keeps the "every rule ID in all domains" definition.
21. Choosing DEEP requires a named part and invariant; without one the choice is STANDARD.
    This turns the trigger list from areas into decisions that a change alters.
22. Audit timing is a policy rule (section 9 of the policy), not a project choice, because
    the unbounded per-step audit was the largest cost read in live use.
23. The version is 0.3.0: the selection rules changed in a way users see.
24. The version is 0.3.1: four corrections (`CHANGELOG.md`), none of which changes a selection
    rule. A grader that accepted an answer the policy refuses is now held by a negative control
    in `evals-controls/`, and `codex/skills/` is treated as generated output that the build
    may rewrite or remove, inside that directory only.
25. The version is 0.4.0: a new entry point and a new setting that users see.
26. The end-to-end gate starts by model decision, with one line of notice, because a question
    before it would be an acknowledgement request; the setting `e2e_gate` turns it off. A row
    that is not `executed_pass` means "not ready", so a missing browser tool never gives "ready".
27. The gate is read-only on the target and writes only its catalog, so that it can run before
    any release without a permission of its own.
28. The policy cut keeps every rule and stops at 75 percent of the old size instead of half; the
    byte budget follows the measured size.
29. The context watch is a separate plugin, `epti-context`, so that EPTI keeps no hook and the
    watch can be removed alone.
30. The hook is passive: SessionStart with source `compact` is the one event whose output
    reaches the model on both hosts. It reads numbers only and prints one line only past a
    threshold: headroom under 50 percent of the window, or base growth over 15 percent since the
    first compaction.
31. One script serves both hosts. Claude Code reads `hooks/hooks.json`, in the directory form
    `node "${CLAUDE_PLUGIN_ROOT}/scripts/context-watch.mjs"`; Codex reads
    `hooks/codex-hooks.json`, whose inline loader finds the script from the environment in any
    shell.
32. Cost per request uses input-equivalent units (input 1, cache read 0.05, cache write 1h 2,
    cache write 5m 1.25, output 5). Codex has no such weights, so its cost and its base breakdown
    are reported as `inconclusive` instead of estimated.
33. Recommendations name what to turn off and its size; nothing is applied.
