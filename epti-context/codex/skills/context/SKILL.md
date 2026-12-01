---
name: context
description: Report selected session context, compaction, token usage, or plugin footprint.
---
# EPTI Context

Keep project cwd. Expand the script to an absolute path from this skill directory. Pass separate arguments.

```
node "../../../runtime/context-watch.mjs" report --host codex --view model --format json --transcript FILE
```

Use a selected file. Ask if missing. Show pre-compaction inputs, startup sizes, retained estimates and advice. Page for details. State coverage. Compare with repeated `--transcript` and `--compare`. Use `--footprint epti` or `--continuity ID`.
