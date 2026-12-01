---
name: context
description: Report selected session context, compaction, token usage, or plugin footprint.
---
# EPTI Context

Keep project cwd. Expand the script to its absolute plugin path. Pass separate arguments.

```
node "${CLAUDE_PLUGIN_ROOT}/runtime/context-watch.mjs" report --host claude --view model --format json --transcript FILE
```

Use a selected file. Ask if missing. Show pre-compaction inputs, startup sizes, retained estimates and advice. Page for details. State coverage. Compare with repeated `--transcript` and `--compare`. Use `--footprint epti` or `--continuity ID`.
