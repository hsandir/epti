<img src=".claude-plugin/icon.png" alt="EPTI" width="80" height="80">

# EPTI - Enterprise Phase Transition Inspection

A test passes. Can a user finish the flow you just changed? EPTI shows which checks ran, what each result proves, and which user journeys still need a test before you hand off a change in Claude Code or Codex.

For example, a webhook handler passes its unit test. Ask EPTI to review a sender retry. The audit can trace whether the second delivery writes another record, point to the relevant code and identify the missing retry test. The end-to-end review can then report whether that journey ran on the target build. You decide whether the remaining gap blocks release.

| Install | Use it when | What you get |
| --- | --- | --- |
| **EPTI** (0.5.0-dev.14) | You are reviewing a change or deciding whether to hand it off. | Findings tied to code and checks, with verification gaps made explicit. EPTI selects relevant checks from 119 rules across 22 engineering domains. |
| **[EPTI-Context](epti-context/README.md)** (0.2.0-dev.16) | A long session keeps compacting and you want to know what to shorten. | One table of visible setup costs and reduction advice, with compaction history in the full report. |

## Install

**Install the V2 development packages directly from GitHub. Neither plugin is published in the official Codex or Claude store.** The first command registers this repository with your host. The second installs EPTI. Run both in your terminal.

For the 2026-12-18 build on Windows, download the [Claude bundle and standalone ZIP files](https://github.com/hsandir/epti/releases/tag/v2-dev-2026-12-18-parity). Extract the Claude bundle and run `Install-Claude.cmd` to install both plugins. Keep the extracted folder as the local install source.

**Codex**

```sh
codex plugin marketplace add hsandir/epti --ref v2
codex plugin add epti@epti-v2
```

**Claude Code**

```sh
claude plugin marketplace add "hsandir/epti#v2"
claude plugin install epti@epti-v2
```

For the session report, use `epti-context@epti-v2` in the second command. Both plugins can be installed independently. EPTI-Context and the optional EPTI evidence runtime use Node.js 24. The main review skills also support advisory review without Node.

For a reproducible install, pin the source to tag `v2-dev-2026-12-18-parity` or verify the downloaded ZIP against that release's SHA-256 inventory. To roll back, select the earlier release, install its packages and restart the host. Keep each extracted Windows release in its own directory.

## Try your first review

In the full Claude package, the first native Edit, Write or NotebookEdit in a main session requires a prior invocation of EPTI policy or a FAST, STANDARD or DEEP profile. Claude receives a retry instruction if it skips the skill. A user-invoked profile also counts. The check survives compaction and clears on session end. Shell commands and subagents are outside its scope. Set EPTI_POLICY_EDIT_CHECK=off to keep just the startup reminder. The edit check uses Node. When local state is unavailable or hook input exceeds 16 MiB, it reports a warning and leaves the edit to normal host permissions. Restart Claude Code after updating.

Open a new session in the project you want to review. Pick a change you know.

| In Codex | In Claude Code | What to look for |
| --- | --- | --- |
| `$epti:audit Review my current diff for retry and data integrity risks.` | `/epti:audit Review my current diff for retry and data integrity risks.` | A rule ID, a finding, and the code or check behind it. |
| `$epti:e2e Can a user complete checkout after a failed payment?` | `/epti:e2e Can a user complete checkout after a failed payment?` | Which journey ran, in which environment, and which step still needs verification. |
| `$epti:status` | `/epti:status` | The review settings in your project. |

For a narrow change use FAST. STANDARD follows a change across related components. DEEP is for a change that puts an important guarantee at risk, such as access control or persistent data integrity. AUTO selects a profile from the change. The local runtime can record scoped evidence. The host needs appropriate access to run checks or walk a journey. [Runtime guide](skills/policy/references/runtime.md) and [verification limits](docs/v2-acceptance.md).

## What EPTI inspects

<details>
<summary>Browse the 22 engineering domains</summary>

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

</details>

## EPTI-Context

Run `$epti-context:context` in Codex or `/epti-context:context` in Claude Code. Claude also shows a short notice after compaction. The explicit command shows the current session and creates the detailed file when storage is enabled. For a cost summary across days or projects, see how the two reports differ. [Context report and ccusage comparison](epti-context/README.md#ccusage-and-epti-context).

## Project and source

Project-specific rules can live in `.epti/overlay.md`. The optional EPTI runtime stores local evidence records. See [privacy](PRIVACY.md), [changes](CHANGELOG.md) and the [MIT license](LICENSE). The [main branch](https://github.com/hsandir/epti/tree/main) contains EPTI 0.4.2 and EPTI-Context 0.1.1.

<details>
<summary>Maintainer checks and scenarios</summary>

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

Verify the generated packages with `node scripts/build-main-packages.mjs --check` and `node scripts/build-context-packages.mjs --check`.

The build checks compare generated files with their sources. The language gate checks English vocabulary and skill size budgets. Review new terms before adding them to `scripts/vocabulary.txt`.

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

</details>
