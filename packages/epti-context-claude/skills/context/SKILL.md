---
name: context
description: Report selected session context, compaction, token usage, or plugin footprint.
---
# EPTI Context

Expand the script to its absolute plugin path. Keep project cwd.

```
node "${CLAUDE_PLUGIN_ROOT}/runtime/context-watch.mjs" report --host claude
```

For a selected file add `--transcript FILE`. Present all Markdown tables, including 24-hour savings, advice, coverage and the full report link in the user's language (default English). Preserve numbers and unknowns. For comparison use `--compare`, plugin size `--footprint epti`, or task scope `--continuity ID`.
