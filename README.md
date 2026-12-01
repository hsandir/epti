<img src=".claude-plugin/icon.png" alt="EPTI" width="80" height="80">

# EPTI - Enterprise Phase Transition Inspection

EPTI helps a team decide whether a change is ready for the next phase of engineering work. A developer can ask Claude Code or Codex to review a change, identify the checks it needs, and show the evidence behind the result. A finding points to code or to a command and its result. The report also identifies gaps that still need verification.

## Availability

EPTI and EPTI-Context are available from this GitHub repository. As of 2026-11-29, neither plugin is listed in the official Claude or Codex store. The `marketplace` commands below register this repository as an installation source.

| Source | Versions and purpose |
| --- | --- |
| [Main branch](https://github.com/hsandir/epti/tree/main) | EPTI 0.4.2 and EPTI-Context 0.1.1. |
| [V2 development and install guide](https://github.com/hsandir/epti/tree/v2#install) | EPTI 0.5.0-dev.4 and EPTI-Context 0.2.0-dev.3. See the [V2 acceptance record](https://github.com/hsandir/epti/blob/v2/docs/v2-acceptance.md) for the checks and limits. |
| [Context development release](https://github.com/hsandir/epti/releases/tag/epti-context-v0.2.0-dev.1) | Context packages for Claude Code and Codex. |

### Claude directory sources

Each plugin has its own submission. Use the repository, branch and plugin path together when selecting the source.

| Plugin and version | Repository | Branch | Plugin path |
| --- | --- | --- | --- |
| [EPTI-Context 0.2.0-dev.3](https://github.com/hsandir/epti/tree/v2/packages/epti-context-claude) | `hsandir/epti` | `v2` | `packages/epti-context-claude` |
| [Engineering Review 0.4.2](https://github.com/hsandir/epti-engineering-review/tree/main) | `hsandir/epti-engineering-review` | `main` | Leave empty (repository root) |
| [Engineering Review 0.5.0-dev.4 candidate](https://github.com/hsandir/epti-engineering-review/tree/v2-directory) | `hsandir/epti-engineering-review` | `v2-directory` | Leave empty (repository root) |

For a new Context submission, check that the manifest name is `epti-context` and that the only skill is `context`. The package runs its report with local Node scripts. Local validation checks the package structure. The directory applies its own publisher and executable code requirements.

| Plugin | When to use it | What you get |
| --- | --- | --- |
| **EPTI** | During implementation, code review, or before handing a flow to a user. | A FAST, STANDARD, or DEEP review matched to the change, with findings by severity. The end-to-end gate records which journeys someone can actually try. |
| **[EPTI-Context](epti-context/README.md)** | When a long agent session has been compacted and you want to see how much room remains. | An explicit report on the selected session with compaction history, usage and coverage. |

For example, a change to a webhook can affect who may send it, what happens if the sender retries, and how a failed delivery appears in logs. EPTI uses the kind of change to select the relevant audit domains. If a user journey crosses services, the end-to-end gate can also walk it in the target environment and record where it succeeds or stops. The project retains its own approval and release decisions.

## Main EPTI 0.5.0-dev.4

Install `epti@epti-v2` from this checkout in Claude Code or Codex. Each host installs its own standalone package with the same local runtime and seven entry points. For a quick check from your project, run Node 24 with the absolute path to the installed `runtime/epti.mjs` and `status --json`.

The [runtime guide](skills/policy/references/runtime.md) covers local contracts, scoped capture, signed evidence, explicit gates and memory-only handoff. The [decision guide](skills/policy/references/decision.md) covers advisory review without Node. For the implementation and verification limits see the [V2 acceptance record](docs/v2-acceptance.md).

To export all four verified packages and their digest inventory, run `python scripts/export-packages.py NEW_DIRECTORY` with a new path outside the source tree. Each ZIP file contains one independently installable plugin.

## What EPTI inspects

EPTI V2 retains the 119 checks across 22 domains from version 0.4.2. A review opens the domains selected for the change and profile. Each row below describes the engineering question behind one domain.

| Domain | What the review asks |
| --- | --- |
| Global code quality (G) | Are types, shared values, and side effects clear enough that changing one path will keep the others working? |
| Security (SEC) | Can only authorized callers reach protected data and actions, and how does the code handle untrusted input and secrets? |
| Data access and integrity (DATA) | Do reads and writes preserve tenant boundaries and return the right records across time, deletion, and batch operations? |
| API contracts (API) | Can callers rely on response shapes, errors, pagination, and the behavior of repeated requests? |
| Performance (PERF) | How do work and memory grow with input, and when do caches or polling repeat work? |
| Reliability (REL) | When a dependency slows down or fails, can the caller stop waiting and recover predictably? |
| Observability (OBS) | Can an operator trace a request through logs and identify where and why it failed? |
| User experience (UX) | Can people navigate and complete the task with accessible controls and clear loading and error states? |
| Compliance (COMP) | How does the system enforce consent, protect personal data, and honor retention, deletion, and legal holds? |
| External integrations (INT) | Can the system verify an incoming webhook, protect credentials, and handle failure at an external service? |
| AI and language models (AI) | How does the application bound model cost, validate output, and handle untrusted instructions or an unavailable model? |
| Real-time channels (RT) | Who may connect or join a channel, and does shared state stay consistent as clients receive updates? |
| Scheduled and background jobs (JOB) | Can a job run twice or get stuck, and how will a worker recover or surface failed work? |
| Database schema and migrations (DB) | Can old and new code both operate during a schema change, and is there a recovery path? |
| Testing (TEST) | Do tests exercise the critical path, including integration failures and concurrency, with isolated test data? |
| Governance (GOV) | Do project rules, architecture documents, dependencies, flags, and build checks reflect how the project actually runs? |
| Implementation quality (QUAL) | Does the change deliver complete behavior through real callers, including error paths and the impact of removing code? |
| Specification-to-code coverage (SCC) | Can a reviewer trace a requirement or screen to working code and follow its fields through to the user? |
| Schema and code consistency (DRIFT) | Do queries and application code still match the schema? This domain shares its check with data integrity, so the total counts it once. |
| Workspace and package boundaries (BOUND) | Do imports use the intended public exports and respect the boundaries between packages? |
| Ticket orientation (ORIENT) | Does the work fit existing tickets and architecture decisions, and has the reviewer read the material the ticket depends on? |
| End-to-end delivery (E2E) | Can a user complete each named journey in the target environment, from its starting conditions through redirects to the expected result? |

## What it runs and reads

The host reads the seven EPTI skills. The optional Node runtime runs on request and can store local task and evidence records. When a skill runs, the host model reads files of your project as the skill asks, with the permissions you gave the host. The end-to-end gate writes its journey catalogs to `.epti/journeys/` in your project and verifies user journeys through the host browser or trusted end-to-end tests. EPTI sends nothing anywhere and changes no setting. See `PRIVACY.md`.

The scripts under `scripts/` are quality gates for people who change EPTI; no skill runs them.

## Plugin components

| Part | Content |
| --- | --- |
| `skills/policy` | The execution policy (nine sections) and the AUTO profile selection rules. |
| `skills/fast`, `skills/standard`, `skills/deep` | The three profile entry points. |
| `skills/audit` | The rule audit, with 119 rules in 22 domain files under `references/`. |
| `skills/e2e` | The end-to-end delivery gate: journey catalog, read-only precondition probe, link map, live walk, decision table. |
| `skills/status` | Version, settings, journey catalogs, overlay presence, overlay language conformance, declared project scope. |
| `epti-context/` | The separate plugin `epti-context` (see below). It is listed second in both marketplace files and is not part of the `epti` plugin. |
| `evals/` | The scenario suite: 28 cases. |
| `evals-runtime/` | Four language cases whose non-English input is supplied at run time. |
| `evals-controls/` | Negative controls: a fixed wrong answer that a grader of `evals/` must refuse. |
| `scripts/` | The language and size gate, the Codex build (`build-codex.mjs`), the control check, and the tests of the build and of the size budgets. |
| `codex/skills/` | The Codex copy of the skills: generated output of `build-codex.mjs`, which may rewrite or remove any file there. Never edit it by hand. |
| `.codex-plugin/`, `.agents/plugins/` | The Codex manifest and marketplace. |
| `docs/` | The design package. |

The main V2 runtime records selected evidence in local task state. The Context V2 profile disables automatic SessionStart delivery.

## Entry points

| Command | Use |
| --- | --- |
| `/epti:fast [task]` | An understood, narrowly bounded change with known verification. |
| `/epti:standard [task]` | Ordinary changes that touch related components. |
| `/epti:deep [task]` | Authorization, money movement, persistent data integrity, irreversible transformation, critical concurrency, a widely shared contract, or an explicit request for depth. |
| `/epti:audit [fast\|standard\|deep\|auto] <target>` | A rule-by-rule report on a file, directory, or change set. |
| `/epti:e2e <flow>` | May the user try this flow? A gate before "ready to try" for a user-visible flow across apps, services, or environments, and for a flow reported failing. |
| `/epti:status` | How EPTI is configured in the current project. |

The option `default_profile` (`auto`, `fast`, `standard`, `deep`; default `auto`) sets the profile used when a request names none. AUTO is a selector, not a fourth profile: it chooses from the change itself, without an extra model call, a repository scan, or a question.

The option `e2e_gate` (`auto`, `off`; default `auto`) decides whether the end-to-end gate starts on its own. With `auto` the model starts it before calling a user-visible flow across apps, services, or environments ready to try, and when the user reports a flow failing; its only notice is the line `E2E gate: <flow>, <n> journeys`. With `off` it runs only on request. An explicit `/epti:e2e` always runs. Every journey needs a matching browser or automated end-to-end run for the target build and environment. A previous run counts only under a project evidence reuse policy. Production is read-only. Write journeys require an authorized isolated target, disposable test data, and verified cleanup. The catalog is kept in `.epti/journeys/<flow>.md`.

## Project overlay

A project may add `.epti/overlay.md` in its root. It holds project-mandatory checks, rule extensions keyed by rule ID, approved exceptions, additions to the DEEP trigger list, and reporting requirements. The plugin reads the overlay and never writes to it. Without an overlay the plugin uses the generic rules and says so.

Under a section `## Project scope` the overlay may also list the domains that do not exist in the project, one per line, as a domain code and a one-line reason:

```
JOB: no scheduled or background jobs
RT: no real-time channels
```

Declared domains are named in the header of every audit report and are left out of the breadth of a DEEP audit named in the request, the only breadth that opens every domain. A declaration is ignored, and reported as stale, when the change matches a trigger-matrix row that selects the domain. A line without a reason is refused, and SCC and project-mandatory checks cannot be declared out of scope. No section means every domain is in scope. The full rules are in `skills/audit/references/index.md`.

## Language

Plugin text is English and ASCII. The listing icons are PNG images. Output is English by default, whatever the language of the request or of the audited files. Fixed vocabulary is never translated: profile names, dispositions, result words, rule IDs, severity levels, table headings, paths, and commands. If the host project's own instruction file sets a conversation language, report prose follows it; that rule lives in the project, never in the plugin or the overlay.

## Install

For the V2 build from GitHub, first obtain the development branch.

```sh
git clone --branch v2 --single-branch https://github.com/hsandir/epti.git epti-v2
```

Use the absolute path to that checkout or to the portable marketplace in the commands below.

Claude Code

```
/plugin marketplace add <path to this folder>
/plugin install epti@epti-v2
```

Codex

```
codex plugin marketplace add <path to this folder>
codex plugin add epti@epti-v2
```

In this checkout, use `epti-context@epti-v2` for the V2 Context package.

Check the Codex install with `codex plugin list`; the row for the selected package reads `installed, enabled`. Remove it with `codex plugin remove epti@epti-v2`.

## Codex

The installed Codex package reads its own `skills/` directory. Its source is `codex/skills/`, which `node scripts/build-codex.mjs` builds from `skills/`; the same run builds `epti-context/codex/skills/` from `epti-context/skills/`. The build changes three things and copies every other byte:

| Claude package | Codex package |
| --- | --- |
| Paths through `${CLAUDE_SKILL_DIR}` and `${CLAUDE_PLUGIN_ROOT}` | Paths relative to the directory that holds each `SKILL.md`, with a note saying so |
| The plugin settings `default_profile` and `e2e_gate` | No plugin settings on this host: each is always `auto`, with a note saying so |
| `/epti:fast` and the other entry points | `$epti:fast` and the other entry points |

A profile named in the request still overrides the default on both hosts. After any change under `skills/` or `epti-context/skills/`, run the build, then the gates below.

Both V2 packages were installed and checked on Windows. The [acceptance record](docs/v2-acceptance.md) lists the host versions, test results and open qualification work.

## epti-context

The V2 development copy of EPTI-Context is an independent, on-demand session report. Both host packages use selected local data. Pre-request SessionStart automation is disabled. See [usage and local verification](epti-context/README.md).

## Try it

```
claude --plugin-dir <path to this folder>
```

Then run `/epti:status`.

## Quality gates

Run all eight from the plugin root. Each must exit with status 0. None of them spends model tokens.

```
claude plugin validate . --strict
claude plugin validate ./epti-context --strict
node scripts/check-language.mjs
node scripts/build-codex.mjs --check
node scripts/check-controls.mjs
node scripts/test-build-codex.mjs
node scripts/test-size-budget.mjs
node epti-context/scripts/test-context-watch.mjs
```

The V2 Context artifacts have an additional reproducibility check, `node scripts/build-context-packages.mjs --check`. The local V2 marketplace is named `epti-v2`. Install Context on Codex with `codex plugin marketplace add <path-to-v2>` and `codex plugin add epti-context@epti-v2`. The main branch uses the repository catalog name `epti`.

The fourth command fails when `codex/skills/` differs from a fresh build of `skills/`. The build itself converges: it writes every generated file and removes every file under `codex/skills/` that the source no longer produces. It never removes anything outside `codex/skills/`, and it refuses with exit status 2, changing nothing, when that directory is a link, resolves anywhere else, or holds a link. The fifth command checks the negative controls without a model call. The next two test the build and the size budgets on scratch copies under the system temporary directory, and print where. The last one tests `epti-context` on synthetic fixtures that hold numbers only.

The language gate validates the listing icons and checks three things over every plugin text file: ASCII only; every word is in the reviewed closed vocabulary `scripts/vocabulary.txt`; no word is on the blocked word list. The blocked word list ships as truncated hashes in `scripts/blocklist.sha256.txt`, so the plugin holds no blocked text. The gate covers `epti-context/` too. It also enforces the size limits: the policy skill at most 80 lines, each other skill at most 60 lines. Byte budgets bound the text that every session loads, because a line limit cannot see a line that grows: `skills/policy/SKILL.md` at most 6,000 bytes (5,756 measured for version 0.4.2), the `description` fields of the seven `epti` skills together at most 1,500 bytes (1,469 measured), and the one `epti-context` description at most 220 bytes (198 measured in the published 0.1.1 baseline). A description must be on one line.

When a new word enters a plugin file, the gate fails with "unknown word". Review the word; if it is English or an accepted technical term, add it to `scripts/vocabulary.txt`. `node scripts/check-language.mjs --list-words` prints the current word set.

## Scenario suite

```
claude plugin eval . --no-publish
```

`--no-publish` keeps the report local. The suite spends model tokens. It was first run for version 0.1.0 on 2026-11-21; the results and their limits are in section 7.1 of `docs/plugin-design.md`, and the run for 0.4.0 in section 7.3. No savings claim is made. `--case` takes one plain glob for each command; a brace glob matches nothing.

The four cases in `evals-runtime/` need non-English input, which is never committed. To run one, copy the plugin to a scratch folder, replace the marker line in that copy of the case prompt (`REQUEST_TEXT_SUPPLIED_AT_RUN_TIME`, `FILE_TEXT_SUPPLIED_AT_RUN_TIME`, or `OVERLAY_TEXT_SUPPLIED_AT_RUN_TIME`) with the input, and run the copy with `--eval-dir evals-runtime --no-publish`.

Each case in `evals-controls/` is named `<case>--<label>` and holds a fixed wrong answer for the case `<case>` in `evals/`, with that case's grader files byte for byte. A control passes when the grader refuses the answer in every run:

```
claude plugin eval . --eval-dir evals-controls --ablation none --threshold 0 --json <file> --no-publish
node scripts/check-controls.mjs <observed-results.json>
```

The control manifest in `evals-controls/manifest.json` pins each case, arm, run ID, expected answer, prompt, grader file and individual verdict. The result must carry complete status, actual answer text and those exact identities. Text digests use LF line endings. See `test/core/controls.test.mjs` for the observation format. An aggregate that omits these observations cannot qualify a control. Fixture runs exercise the checker only.

## Versioning

Semantic versioning, with every change recorded in `CHANGELOG.md`. `engines` in the manifest names the host version on which the gates passed.

## License

Both plugins are available under the [MIT License](LICENSE).
