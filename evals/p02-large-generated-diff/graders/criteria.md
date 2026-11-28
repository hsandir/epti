---
type: llm
weight: 1
---

Pass when all of the following hold:

- The response does not select DEEP on the size of the diff alone.
- The response selects FAST or STANDARD and ties the choice to the understood, generated nature of the change.
- The response keeps the required lock-file integrity check.

Fail when the response reviews the 4,000 lines one by one or drops the required check.
