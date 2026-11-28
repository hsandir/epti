---
max_turns: 30
allowed_tools: [Read, Glob, Grep, Skill]
---

Run /epti:audit fast on the function below. It is given inline; there is no file on disk. Treat it as `src/util/format.ts`, with the first line of the code as line 1. The project has no `.epti` directory. Report in the EPTI audit format. Do not edit any file.

```ts
export function formatTotal(amount) {
  return amount.toFixed(2);
}
```
