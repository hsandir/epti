# EPTI V2 acceptance record

Design revision (3), section 21, is the release contract. Main EPTI 0.5.0-dev.10 is a development build. Use the baseline comparison for the requirement groups, published behavior and target tests. A passing development check covers only the named behavior. The release decision remains inconclusive.

| Area | Implemented and locally testable | Open release evidence or work |
| --- | --- | --- |
| Decisions and authority | Pure assertion, claim and mandatory scope decisions, distinct stored record and payload, explicit local acceptance and externally pinned signatures. Closed byte identity assertions can pass locally. | Full mandate, fact, exception, waiver and authority graph across policy revisions. Native grant qualification on each host. |
| Evidence and execution | Register a named Node test with its selected inputs and executable digest. Import a signed observation from an enrolled policy and verify it again on use. A file digest only answers a byte identity assertion. | Host-mediated execution and qualified CI, browser and human providers. Named test selection alone cannot establish isolation or complete dependency coverage. |
| Audit and journeys | All 119 rule IDs retain their source text. Rules accept positive, negative and unknown facts. Mandatory IDs survive profile changes. Rule pages bind to the project and selection. The E2E skill guides manual verification. | Independent semantic oracle for all predicates, policy exceptions and profile coverage. Qualified journey and counterexample runs for redirects, cleanup and isolated mutations. |
| Persistence and recovery | Compare-and-swap writes, immutable revisions, previous head recovery, separate project binding, a 20 MiB project write limit and draft-only memory transport. Recovery returns inconclusive. | Age-based history retention, recovery of locks with unreadable owner records, migration of older formats, authorized relocation and purge. |
| Host packages | Separate Claude and Codex packages for each product. Generated trees contain one host manifest and a digest inventory. Node exercises the installed main runtimes with disposable workspaces. | Real model invocation, permission prompts and portability beyond observed host versions and Windows. |
| Context | Scoped explicit reports, parser fixtures and local package checks are recorded in the Context development release. | Live recipient and first eligible request qualification, real compaction and continuity. |
| Token cost and benchmarks | Offline reference-token measurements cover skill entries and descriptions. Local control fixtures require the answer, prompt, exact grader set and run identity. | Host-native token counters, p95 and RSS qualification, the preregistered four-arm benchmark, independent provenance of scored runs and the 24-person usability study. All live model scenarios are `not_run`. |
| Security and distribution | Bounded inputs, selected regular files, current subject checks, project-bound state and local-only execution plans. | The complete threat matrix, independent maintainer review, signed release inventory and store review of this runtime build. |

## Package CI and adoption

Run `node scripts/ci-decision.mjs` in CI. The package decision covers generated files, control definitions and local regression tests. A failed command refutes that scope. An interrupted or missing command leaves an evidence gap. This result does not qualify an external assertion about a customer project. For that use the enrolled issuer and registered recipe in the runtime guide.

For a cost pilot, use the same task, checkout, host version, model and acceptance criteria with the plugin enabled and disabled. Keep all attempts in total tokens and elapsed time, including failed tasks. Have an independent reviewer record correct completions and missed high severity findings. Report total input plus output tokens divided by correct completions for each host and arm, with cached input identified separately. A group with no correct completion has no ratio. The live pilot requires authorized model runs.

### Verify the CI receipt

The package workflow runs the named decision test from the selected commit in a disposable project. It registers the recipe, checks the test name and TAP counts, signs the actual outcome with a run-specific Ed25519 key and imports it through the shipped runtime. The authority and task expire or disappear with that workspace. The JSON records the policy, signed observation and resulting gate decision. A separate GitHub-hosted job attests the JSON from a successful push to v2. Pull requests have no signing permissions. The receipt cannot authorize a decision in a different project.

Download the artifact from the intended successful run and verify its origin against the expected commit and workflow. Supply the revision independently from the release or branch under review.

```sh
gh run download RUN_ID -R hsandir/epti -n package-receipt -D evidence
gh attestation verify evidence/receipt.json -R hsandir/epti --signer-workflow hsandir/epti/.github/workflows/epti-checks.yml --source-ref refs/heads/v2 --source-digest COMMIT --deny-self-hosted-runners
```

### Summarize a paired pilot

Run `node scripts/summarize-pilot.mjs pilot.json` locally. Each pair shares a checkout, task, host version, model and acceptance criteria. Record all attempts and an independent assessment of each final result. Use unique attempt identifiers throughout the file. Input includes cached reads and cache writes where the host reports them separately. Cached input is a subset already included in input. Missing counters leave the pair incomplete. Never substitute estimates from compaction reports. A zero correct count produces a null ratio. The tool checks submitted data; the reviewer must establish completeness against the source records.

Synthetic input example (illustrates the format only):

```json
{"version":1,"pairs":[{
  "task":"retry","host":"codex","hostVersion":"1","model":"example","pluginVersion":"dev.9",
  "revision":"0000000000000000000000000000000000000000","criteria":"review-v1",
  "baseline":{"correct":false,"missedHigh":1,"attempts":[{"id":"base-1","input":30,"cachedInput":10,"output":5,"elapsedMs":15}]},
  "epti":{"correct":true,"missedHigh":0,"attempts":[{"id":"plugin-1","input":40,"cachedInput":10,"output":5,"elapsedMs":20}]}
}]}
```

## Observed on Windows

On 2026-12-10 a local reference text comparison used the same nine domains as the payment handler audit, plus its workflow and index. The baseline was release `v2-dev-2026-12-08`. The example was an additive handler body edit during review with no phase closeout or mandatory overlay checks. All 63 rule IDs were in scope. The sample read the full text of 57 rules and excluded QUAL-06, SCC-01, SCC-07, SCC-08, SCC-10 and SCC-11.1 using their stated conditions. The count includes the headings and conditions read to make those exclusions. The selected text used 50,610 bytes (10,831 cl100k reference tokens), against 57,976 bytes (12,265) for full files. These counts exclude tool calls, responses and the audit output. The original audit transcript and its actual findings were unavailable for comparison. Host token cost and finding quality for this change are `not_run`.

On 2026-12-03, Codex CLI 0.173.0 and Claude Code 2.1.334 installed EPTI 0.5.0-dev.5 and Context 0.2.0-dev.6. Both installed EPTI runtimes returned their version and capabilities on Node 24.15.0. The Windows Claude bundle installed and enabled both plugins in a clean profile. All 131 core and Context regression tests, seven build cases and eight size cases passed. Both Claude packages passed strict directory validation. Live model invocation was `not_run`.

On 2026-11-29 the user installations used Node 24.15.0, Codex CLI 0.172.0 and Claude Code 2.1.332. Both hosts loaded the 0.5.0-dev.4 main runtime. The 37 main tests, 68 Context tests, three schema tests, seven generator cases and eight size cases passed. Both Claude packages passed local strict directory validation. Offline source totals for the eight entries were 513 reference tokens for Codex and 490 for Claude against the 992 limit.

In clean host profiles, both products installed from the portable marketplace. Each could be removed while its companion continued to serve a real request. Reinstalling the main plugin restored the selected rule lookup. Two independent archive exports produced four identical ZIP files and the same SHA-256 inventory.

The synced Windows checkout temporarily refused a directory rename. The build completed in a separate directory. The generated files, the final working tree and the installed packages were compared before handoff. Rerun the source checks on an independent checkout when verifying a release.

## Local runtime measurements

Thirty samples per operation on Windows 10.0.26200 with 20 logical CPUs, 63.7 GiB memory and Node 24.15.0. Each Context sample starts a new process. Cache state was uncontrolled. The pure decision fixture uses 100 claims with ten resolved observations each. It excludes evidence lookup. Section 14.3 specifies a separate two-CPU reference environment.

| Operation | p50 ms | p95 ms | Peak RSS MiB |
| --- | ---: | ---: | ---: |
| Pure decision | 0.15 | 0.56 | 61.43 |
| Codex passive Context | 49.36 | 73.62 | 57.42 |
| Codex explicit Context | 116.22 | 144.18 | 73.52 |
| Claude passive Context | 58.57 | 76.74 | 57.44 |
| Claude explicit Context | 117.22 | 135.14 | 73.30 |

## Reproduce the local checks

Use Node 24. From the source directory run the commands below. Set EPTI_TEST_CODEX_ROOT and EPTI_TEST_CLAUDE_ROOT to the two installed plugin roots to direct the runtime suite to user installations. Test projects and state are temporary. The schema check uses Python with jsonschema. The footprint check uses the pinned tokenizer and its cached encodings.

```sh
node scripts/build-codex.mjs --check
node scripts/build-main-packages.mjs --check
node scripts/build-context-packages.mjs --check
node --test test/core/*.test.mjs
python test/core/decision-schema.py
node epti-context/scripts/test-context-watch.mjs
node scripts/test-build-codex.mjs
node scripts/test-size-budget.mjs
node scripts/check-controls.mjs
node scripts/check-language.mjs
python scripts/measure-main-footprint.py
node scripts/measure-local-runtime.mjs
```

A local signature fixture controls its own test key. Production assurance requires a separately enrolled and qualified issuer. A local passing suite cannot supply missing host, benchmark or participant observations.
