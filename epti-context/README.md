# EPTI-Context

Read the compaction history and token measurements of a selected session. Use the Context skill in Claude Code or Codex, or run the script with Node 24 from the project working directory. The two installable host packages each contain their own runtime and skill. This V2 copy is under development.

```sh
node "/absolute/plugin/path/scripts/context-watch.mjs" report --transcript "/selected/session.jsonl"
node "/absolute/plugin/path/runtime/context-watch.mjs" report --transcript "/selected/session.jsonl" --view model --format json
```

From a local checkout, add the V2 marketplace and install `epti-context@epti-v2`. For Claude Code, use `/plugin marketplace add <path-to-v2>` then `/plugin install epti-context@epti-v2`. For Codex, use `codex plugin marketplace add <path-to-v2>` then `codex plugin add epti-context@epti-v2`.

Select a file you have permission to read. Without a qualified host index, a session ID alone yields SESSION_UNAVAILABLE. A file without project identity is marked unbound_local_file. Comparing files requires a matching project binding.

| Option | Behavior |
| --- | --- |
| --host claude or --host codex | Require a matching format. Use --session ID to check identity. |
| --compare --transcript A --transcript B | Compare only selected sessions. An authorized host index can supply files for --compare --project ROOT. |
| --since TIME and --until TIME | Select event times. File modification time has no effect on this interval. |
| --periods label=TIME,... | Name time periods in an explicit comparison. Workload and model mix can differ. |
| --window N | Show an input headroom scenario using a positive integer window. |
| --floor N | Minimum estimated attachment size to display. Estimates use bytes divided by four. |
| --footprint epti | Show packaged text size and qualified observations. Shipped bytes alone cannot establish actual delivery or cost. |
| --continuity ID | Read a limited view when a trusted adapter supplies a current scoped grant. --task-revision, --scope, --scope-revision and --projection select authorized data. |
| --view model or --view full | Select a small model page or local detail. The skill output is visible to the model. Unknown recipients receive redacted output. |
| --format json and --cursor TOKEN | Return a structured page. Repeat the same selection for another page. A changed source invalidates the cursor. |

A compaction event, summary size, first eligible request input and full active context represent different observations. Missing request-start evidence prevents attributing a completion to a compaction. A confirmed zero remains zero. Input-equivalent estimates require matching tariff and usage fields.

SessionStart precedes the first eligible request. Both shipped host profiles disable automatic delivery. The explicit report works independently. No background service polls the session. An explicit invocation starts one bounded worker.

From the repository root, run `node scripts/build-codex.mjs`, then `node scripts/build-context-packages.mjs`. Verify with `node scripts/build-context-packages.mjs --check` and `node epti-context/scripts/test-context-watch.mjs`. See [privacy](PRIVACY.md).

## Qualification

| Host and surface | Evidence in this development copy |
| --- | --- |
| Windows, Node 24.15.0, Codex CLI 0.172.0 | The local package was installed and enabled. The installed report read an exact selected live Codex session and returned numeric latest and cumulative observations. Unrecognized event types left coverage partial. The observed session had no compaction. |
| Claude Code on Windows | Strict directory validation and synthetic Claude JSONL fixtures. Live host invocation and post-compaction measurement remain unqualified. |
| Automatic warning on either host | Disabled. No qualified native first-request, recipient and atomic delivery contract. |
| Read-only continuity | Local tests cover a trusted adapter, successful and revoked grants, unavailable sources and bounded pages. The independent main V2 plugin and real host grant provider are pending. |
| Other operating systems, workload cost and task outcomes | No live qualification or comparative user study in this run. |

The pre-release package version is 0.2.0-dev.1. Installation from the local V2 marketplace is independent of GitHub or a directory submission.
