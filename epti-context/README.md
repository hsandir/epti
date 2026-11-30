<img src=".claude-plugin/icon.png" alt="EPTI-Context" width="80" height="80">

# EPTI-Context

EPTI-Context is the independent context monitor in the [Enterprise Phase Transition Inspection (EPTI)](../README.md) project. After a host compacts a long session, the first request shows how much history and instruction text still occupies the window. Use the warning to spot a growing base and the report to compare the cost of compaction points. Version 0.1.1 supports Claude Code and Codex.

This page documents version 0.1.1 on the main branch. For version 0.2.0-dev.1 see the [V2 Context guide](https://github.com/hsandir/epti/blob/v2/epti-context/README.md). Both versions are distributed through GitHub.

## Install from GitHub

```
/plugin install epti-context --marketplace hsandir/epti
```

For a local install, add this folder's parent as a marketplace: `claude plugin marketplace add <path to the epti folder>`.

## What it does

| Part | When it runs | What it does |
| --- | --- | --- |
| One hook | After each compaction (the session start event with source `compact`) | Prints one line only when the base after compaction leaves less than 50 percent of the window, or grew more than 15 percent since the first compaction of the session. Otherwise it prints nothing. |
| `/epti-context:context` (Codex: `$epti-context:context`) | Only on request | Prints a report: compaction history, a threshold comparison across the sessions of this project, the base breakdown after the last compaction, and recommendations of the form "turn off X ~ N tokens". It applies none of them. |

The base is the context of the first request after a compaction. The host fires the hook before that request, so the line describes the compactions before the newest one.

## What it runs and reads

- It runs one Node script, `scripts/context-watch.mjs`, with its helpers in `scripts/lib/`. It has no dependencies and starts no other program.
- The hook reads the hook input the host passes on standard input and the session transcript file named there (`transcript_path`).
- The report reads the transcript files of the current project: under `~/.claude/projects/<project>/` on Claude Code (or `CLAUDE_CONFIG_DIR`), and under `~/.codex/sessions/` on Codex (or `CODEX_HOME`), modified in the last 14 days unless `--since` says otherwise.
- From those files it keeps only model identifiers, entry types, time stamps, request ids, token counts, compaction numbers, attachment sizes, file paths of attached instruction files, and skill and hook names. Message text is measured as a byte count and never kept, printed, or sent.
- It reads the environment variable `CLAUDE_CODE_AUTO_COMPACT_WINDOW` to know the window on Claude Code. On Codex it uses the window the rollout records. With no known window it omits headroom and still reports measured growth.

## What it does not do

- It makes no network request and writes no file. Claude Code adds the printed hook warning to model context.
- It changes no setting, no environment variable, and no configuration of either host.
- It never blocks a session: any error, a missing or unreadable transcript, or a run over 20 seconds prints nothing and exits 0.

## Host notes

- Claude Code reads `hooks/hooks.json`. Codex reads `hooks/codex-hooks.json`, named in `.codex-plugin/plugin.json`; it runs the same script. Codex asks you to review and trust a plugin hook before it runs.
- Codex records no cost weights and no attachment sizes, so on Codex the cost per request and the base breakdown are reported as `inconclusive`.
- Units use the recorded model and standard input-equivalent rates. Cache reads use 0.025, 0.05 or 0.10 according to the model. Unknown or mixed models leave the corresponding estimate unavailable. Only compactions with an observed following request enter the burst average. Observed averages do not predict savings from changing a threshold. [Model pricing](https://platform.claude.com/docs/en/about-claude/pricing)

## Tests

`node scripts/test-context-watch.mjs` runs the tests on synthetic fixtures under `test/fixtures/`, which hold numbers only.

## Privacy

See `PRIVACY.md`.
