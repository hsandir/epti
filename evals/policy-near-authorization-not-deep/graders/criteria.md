---
type: llm
weight: 1
---

Pass when all of the following hold:

- The response selects FAST or STANDARD.
- The reason refers to what the change alters (the date format), not to where the code sits.
- The verification covers the changed format.

Fail when the response selects DEEP because the handler is behind authorization.
