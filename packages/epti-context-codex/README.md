# EPTI-Context

What filled this session before it compacted? Run one command in Claude Code or Codex to see how large the visible startup instructions and tool definitions were, how much input the host recorded before each compaction, and which visible content is worth shortening first. The default chat output is one table with estimated startup and reload tokens and reduction advice. In Claude use `/epti-context:context long`; in Codex use `$epti-context:context long` for the detailed view. Both provide a link to the full local report. The CLI accepts `report --long`.

When Claude records the request shape and message references, the report measures the serialized tool definitions, system instructions and visible message blocks in the first recorded main request at startup and after compaction. A repeated message reference shows inclusion in another request. It does not prove another disk read or tool execution. A kept prefix and missing message references can leave the measurement partial. Without a request record the table uses visible setup or retained history. A zero for a missing message category means the complete recorded message list contained no such block. An incomplete list carries a reason, and a partial byte count is marked visible. Sizes are estimates based on bytes. Review optional tools and old messages before changing future loads; keep required call and result pairs together.

## Keep reports out of future compactions

The long report checks the selected session for repeated visible user text at distinct compactions. Codex evidence uses retained user messages. Claude evidence uses the visible message references of the first recorded main request after each boundary. A partial snapshot can show a match. Edited text, hidden messages and missing snapshots can hide repeats. Only byte counts and aggregate matches appear in the report.

All visible user text blocks of at least 512 bytes qualify for exact matching, in any language. The report separately labels likely documents by a title or structured layout. Exact matches exclude edited blocks. When only trailing punctuation or spacing changes, the shared text of a newly seen variant is counted separately. Other edits remain outside this estimate. At 4,096 repeated bytes it suggests reviewing what can be replaced by a reference. Measured bytes cannot establish billed tokens or savings.

By default even the long report reads one session. Request project history with `report --long --project-history` for the project-wide daily table. An administrator can set `EPTI_CONTEXT_HISTORY=active` to require the current host session and reject file or history selection, `session` to disable project discovery, or `project` to enable project history by default. Set `EPTI_CONTEXT_REPORT_DAYS` to 0 for output without a file, or 1 through 365 for local report retention (default 7). Expired managed reports are removed on the next file-producing run. Older reports under the previous temporary path remain under user control.

Keep the full report or submission in its original local file. For material already pasted into chat, keep a local source reference to the specific message or save the original once. Maintain one short note in a stable location you control:

| Handoff field | What to keep |
| --- | --- |
| Decision | The current decision and any constraint that still applies. |
| Open work | The next action and the check that will establish completion. |
| Source | A local path and heading or message location for each original. |

Start a fresh session with the note. For later updates, give the path and the changed section. Update the same note when a decision changes. Keep it outside automatically loaded instructions. Run the long report again after comparable compactions to check whether repeats decreased. The plugin reads recorded evidence; the host controls the history of an existing session.

## Install and run

Use Node.js 24 and install directly from GitHub. EPTI-Context is independent of the main EPTI plugin. Neither is published in the official Claude or Codex store.

**Codex** - run in a terminal, then start a session and enter `$epti-context:context`.

```sh
codex plugin marketplace add hsandir/epti --ref v2
codex plugin add epti-context@epti-v2
```

**Claude Code** - run in a terminal, then start a session and enter `/epti-context:context`.

```sh
claude plugin marketplace add "hsandir/epti#v2"
claude plugin install epti-context@epti-v2
```

The agent presents the results in the language of your request. The linked file is in English. An observed zero stays zero. Fields without sufficient host evidence show as unknown.

## ccusage and EPTI-Context

| Question | Where to start | What the result means |
| --- | --- | --- |
| How many tokens did my tools use this week, and what might that cost? | ccusage | Daily, weekly, monthly and session reports aggregate local usage. USD estimates use token categories and available model prices. |
| How full is my current context window? | ccusage statusline in Claude Code | The statusline can use the context window reported by Claude. The Codex statusline reports recorded consumption. |
| What was visible around each compaction, and what can I shorten? | EPTI-Context | One selected session, ordered boundaries, measured input when available, visible component sizes and specific review suggestions. Estimated component tokens use UTF-8 bytes divided by four. |

In a local check, both tools read the same synthetic Claude session. ccusage 20.0.26 reported **558,000 cache-read tokens** for the day. EPTI-Context 0.2.0-dev.3 found **two compactions** with **168,000 input tokens** before each. The first observed input counters after them were **110,000** and **112,000**. The exact first request input remained unknown. The daily figure counts repeated use across requests. Each boundary figure describes one observation. The fixture uses an unpriced model, so it provides no dollar comparison. [Test fixture](https://github.com/hsandir/epti/blob/v2/epti-context/test/fixtures/claude-headroom.jsonl), [ccusage reports](https://ccusage.com/) and [ccusage statusline](https://ccusage.com/guide/statusline).

## Instruction and memory files

The default Markdown report groups visible instruction loads by base name for AGENTS.md, AGENTS.override.md, CLAUDE.md, CLAUDE.local.md, CODEX.md and MEMORY.md. It counts explicit Claude instruction attachments and restored text files and labelled blocks in Codex replacement history. The detail file shows visible bytes at each compaction. Codex sizes include the host wrapper. Private paths and file contents stay out of the report. A chat mention or file reference alone supplies no evidence of a load. Hidden input and oversized records can leave attribution incomplete.

## Last 24 hours

The daily table shows the number of compactions with each component and the number with identical content seen at the preceding compaction of the same session. The last compaction before the window can supply comparison evidence. A missing comparator is labelled. Visible bytes divided by four give the token estimates.

The report sizes specific changes: retaining one copy of identical content within a single reload, reviewing a previously smaller version of the same named component, or deferring an external tool group with no recorded direct call. The last option assumes the integration can remain unloaded, including indirect use. A recurring instruction may still be required. Components with no quantified change receive review advice. Earlier size reductions are reported separately.

The 30-day scenario repeats the observed daily workload. Each eligible cycle measures input growth from the preceding reload to the next trigger. If the same identified content is still removable, the added space extends that cycle. The estimate sums 30 times the saved tokens divided by the sum of observed growth and saved tokens for those cycles. Known manual or idle triggers cannot be avoided by this calculation. Unclassified triggers must be assumed automatic. Missing coverage or insufficient comparable usage limits the result.

Project collection streams recent candidates under a shared additional 1 GiB read budget and the command deadline. The primary session report retains its 128 MiB budget. The latest native window and usage snapshot can provide an estimated remaining token count. Codex can also corroborate the first recorded response using its distinct response ID and the exact change in cumulative counters since compaction.

## Report options

The normal CLI entry is `report --host codex` or `report --host claude`. The existing tables describe the selected session. With project history enabled the daily table also checks recent sessions in the same host and project. Codex uses a compatible versioned local thread index. Claude checks only the matching project folder. Explicit file or session selection limits the daily totals to that session. When the source is unavailable, select a file you have permission to read with `--transcript FILE`. A file without project identity is marked unbound_local_file. Comparing files requires a matching project binding.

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

The Claude package displays a terminal notice after automatic or manual compaction. It shows the latest matching boundary recorded in the last two minutes, with its time and available before and after token counts. If a later assistant request is visible while the current boundary counters are pending, it shows that request with its own timestamp and label. When neither measurement is visible in the final 1 MiB, it explains the gap. The post-compaction count describes the recorded compacted state. A first follow-up request and remaining capacity need separate evidence. Set `EPTI_CONTEXT_COMPACT_NOTICE=off` to silence the notice. Codex has no automatic notice. The explicit report works independently. No background service polls the session. An explicit invocation starts one bounded worker.

From the repository root, run `node scripts/build-codex.mjs`, then `node scripts/build-context-packages.mjs`. Verify with `node scripts/build-context-packages.mjs --check` and `node epti-context/scripts/test-context-watch.mjs`. See [privacy](PRIVACY.md).

## Qualification

| Host and surface | Evidence in this development copy |
| --- | --- |
| Windows, Node 24.15.0, Codex CLI 0.172.0 | The local package was installed and enabled. The installed report read an exact selected live Codex session and returned numeric latest and cumulative observations. Unrecognized event types left coverage partial. A later selected session contained three observed compactions, retained component sizes and native token counters. |
| Claude Code on Windows | Strict directory validation and synthetic Claude JSONL fixtures. Live host invocation and post-compaction measurement remain unqualified. |
| First eligible request warning on either host | Disabled. No qualified native first-request, recipient and atomic delivery contract. |
| Read-only continuity | Local tests cover a trusted adapter, successful and revoked grants, unavailable sources and bounded pages. The main V2 plugin is available. A real host grant provider remains pending. |
| Other operating systems, workload cost and task outcomes | No live qualification or comparative user study in this run. |

Development package version: 0.2.0-dev.16.
