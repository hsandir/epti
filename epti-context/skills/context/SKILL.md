---
name: context
description: Report selected session context, compaction, token usage, or plugin footprint.
---
# EPTI Context

Keep project cwd. Expand the script to its absolute plugin path. Pass separate arguments.

```
node "${CLAUDE_PLUGIN_ROOT}/runtime/context-watch.mjs" report --host claude --view model --format json --transcript FILE
```

Use selected or host-authorized FILE. Ask if missing. Never search an archive. Report coverage and unknowns. Output is model-visible. Compare with repeated `--transcript` and `--compare`. Use `--footprint epti` or `--continuity ID` for a granted task.
