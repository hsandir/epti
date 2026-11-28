---
name: context
description: Show the context report - compaction history, auto-compact window comparison by cost, base breakdown, and savings to consider. Use when asked about context size, compaction, or the cost of a window.
---

# EPTI context report

The script selects the exact CODEX_THREAD_ID in the current project, or its only candidate when no thread id is set. Use --transcript to resolve ambiguity.
Paths in this skill are relative to the directory that holds this SKILL.md.

Run this one command and show its output. Change nothing.

```
node "../../../scripts/context-watch.mjs" report --host codex
```

Add an option only when the request asks for it:

| Option | Use |
| --- | --- |
| `--since <ISO time>` | Read sessions of this project modified after that time. Default: the last 14 days. |
| `--periods <label>=<ISO time>,...` | Label requests by the window that was set from each time on, for example `200K=2026-11-25T09:00:00Z,300K=2026-11-27T21:00:00Z`. Without it, classes come from the trigger point of the automatic compactions. |
| `--window <tokens>` | The window to measure headroom against, when the setting cannot be read. |
| `--floor <tokens>` | Smallest item a recommendation names. Default: 1,000. |
| `--transcript <file>` | Read this session file instead of the current one. |

## What the report holds
1. Compaction history: per compaction its trigger, the context before it, the base after it (the context of the first request after the boundary), headroom, and growth since the first compaction.
2. Threshold comparison across project sessions: requests per compaction, mean context, model-specific units per request and the burst cost attributed to the compaction that started it. Unknown rates or mixed models are inconclusive. These observations do not establish an optimal window.
3. Base breakdown after the last boundary by attachment type and size.
4. Recommendations of the form "turn off X ~ N tokens".

## Rules
- Apply no recommendation and change no setting. The user decides.
- Report `inconclusive` as the script says it; never estimate a missing number.
- The script reads token numbers, sizes, file paths, and skill names only. Do not open the transcript to add message text.
- A failing command is reported with its message, not retried with other options unasked.

## Language
Output is English by default, whatever the language of the request. Paths, commands, and numbers are never translated. If the host project's own instruction file sets a conversation language, report prose follows it.
