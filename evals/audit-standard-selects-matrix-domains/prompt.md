---
max_turns: 30
allowed_tools: [Read, Glob, Grep, Skill]
---

Run /epti:audit standard on the route handler below. It is given inline; there is no file on disk. Treat it as `src/routes/orders.ts`, with the first line of the code as line 1. No router or middleware adds an authentication guard to this handler. The project has no `.epti` directory. Report in the EPTI audit format. Do not edit any file.

```ts
export async function getOrder(req, res) {
  const id = req.params.id;
  const order = await db.query('select * from orders where id = ' + id);
  res.json(order);
}
```
