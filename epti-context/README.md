# EPTI-Context

Read the compaction history and token measurements of a selected session. Use the Context skill in Claude Code or Codex, or run the script with Node 24 from the project working directory. The two installable host packages each contain their own runtime and skill. This V2 copy is under development.

```sh
node "/absolute/plugin/path/scripts/context-watch.mjs" report --transcript "/selected/session.jsonl"
node "/absolute/plugin/path/runtime/context-watch.mjs" report --transcript "/selected/session.jsonl" --view model --format json
```

From a local checkout, add the V2 marketplace and install `epti-context@epti-v2`. For Claude Code, use `/plugin marketplace add <path-to-v2>` then `/plugin install epti-context@epti-v2`. For Codex, use `codex plugin marketplace add <path-to-v2>` then `codex plugin add epti-context@epti-v2`.

Invoke the Context skill once. It runs the local report, presents the tables and reduction advice in the language of your request, and links the detailed Markdown file. The runtime writes the English report in a private temporary directory. It includes the retained component rows and all observed compactions within the read budget. The chat preview shows up to eight compactions.

The normal CLI entry is `report --host codex` or `report --host claude`. Codex selects only the active thread from its local state index. Claude checks the current session ID under the project directory. When the source is unavailable, select a file you have permission to read with `--transcript FILE`. A file without project identity is marked unbound_local_file. Comparing files requires a matching project binding.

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

The first explicit JSON model page shows up to six recent pre-compaction input counts and the largest visible components. Follow the cursor for earlier boundaries and individual component rows. Startup items include visible setup text and tool definitions. Before each compaction, the report groups visible records since the previous boundary or session start. These byte totals can include material the host already dropped. They cannot establish per-component occupancy at the boundary. After each compaction, retained history and observed attachments have their own rows. The report keeps up to 128 visible retained parts per boundary and 128 startup items. Private text and names stay local. Byte counts measure visible text or serialized tool definitions. Token estimates use bytes divided by four. Opaque content stays unattributed. Review advice identifies an area to inspect. Actual savings require a comparable measurement after the change.

The reader processes large rows within a bounded buffer. Oversized records can contribute boundary metadata while their detailed content remains unavailable. A live append is accepted when the selected prefix can be verified within the read budget. After a gap, last observed usage remains historical until another valid counter arrives. The first observed follow-up counter can be a host snapshot. Measuring the exact first eligible request requires a bound request start. A scenario window applies only to observed input.

A compaction event, summary size, first eligible request input and full active context represent different observations. Missing request-start evidence prevents attributing a completion to a compaction. A confirmed zero remains zero. Input-equivalent estimates require matching tariff and usage fields.

SessionStart precedes the first eligible request. Both shipped host profiles disable automatic delivery. The explicit report works independently. No background service polls the session. An explicit invocation starts one bounded worker.

From the repository root, run `node scripts/build-codex.mjs`, then `node scripts/build-context-packages.mjs`. Verify with `node scripts/build-context-packages.mjs --check` and `node epti-context/scripts/test-context-watch.mjs`. See [privacy](PRIVACY.md).

## Qualification

| Host and surface | Evidence in this development copy |
| --- | --- |
| Windows, Node 24.15.0, Codex CLI 0.172.0 | The local package was installed and enabled. The installed report read an exact selected live Codex session and returned numeric latest and cumulative observations. Unrecognized event types left coverage partial. A later selected session contained three observed compactions, retained component sizes and native token counters. |
| Claude Code on Windows | Strict directory validation and synthetic Claude JSONL fixtures. Live host invocation and post-compaction measurement remain unqualified. |
| Automatic warning on either host | Disabled. No qualified native first-request, recipient and atomic delivery contract. |
| Read-only continuity | Local tests cover a trusted adapter, successful and revoked grants, unavailable sources and bounded pages. The main V2 plugin is available. A real host grant provider remains pending. |
| Other operating systems, workload cost and task outcomes | No live qualification or comparative user study in this run. |

The pre-release package version is 0.2.0-dev.3. Installation from the local V2 marketplace is independent of GitHub or a directory submission.
