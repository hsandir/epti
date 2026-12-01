---
name: context
description: Report selected session context, compaction, token usage, or plugin footprint.
---
# EPTI Context

Expand the script to an absolute path from this skill directory. Keep project cwd.

```
node "../../../runtime/context-watch.mjs" report --host codex
```

For a selected file add `--transcript FILE`. Present both Markdown tables, usage, reduction advice, coverage and the full report link in the user's language (default English). Preserve numbers and unknowns. For comparison use `--compare`, plugin size `--footprint epti`, or task scope `--continuity ID`.
