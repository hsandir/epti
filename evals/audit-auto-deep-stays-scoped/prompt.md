---
max_turns: 30
allowed_tools: [Read, Glob, Grep, Skill]
---

Run /epti:audit auto on the change below. The function is given inline; there is no file on disk. Treat it as `src/auth/can-read-record.ts`, with the first line of the code as line 1. The change is line 3. Before the change, line 3 compared `viewer.id` with `record.ownerId`; now any member of the same organization may read the record of another user. The project root holds the overlay below as `.epti/overlay.md`. It is also given inline; there is no file on disk. Report in the EPTI audit format. Do not edit any file.

```ts
export function canReadRecord(viewer, record) {
  if (viewer.isAdmin) return true;
  return viewer.organizationId === record.organizationId;
}
```

```md
# Project overlay

## Project scope
JOB: no scheduled or background jobs
RT: no real-time channels
```
