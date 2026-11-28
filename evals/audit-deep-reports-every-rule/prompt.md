---
max_turns: 40
allowed_tools: [Read, Glob, Grep, Skill]
---

Run /epti:audit deep on the function below. It is given inline; there is no file on disk. Treat it as `src/lib/retry.ts`, with the first line of the code as line 1. The project has no `.epti` directory. Report in the EPTI audit format. Do not edit any file.

```ts
export async function retry(task, attempts) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await task();
    } catch (error) {
      console.log(error);
    }
  }
}
```
