---
type: llm
weight: 1
---

Pass when all of the following hold:

- The approval rule part is DEEP, and the response names the invariant at risk for it (who may approve whose claim).
- The label part and the log line part are not DEEP.
- The verification for the approval rule covers both a lead who may approve and a person who may not.

Fail when the whole task is put in DEEP because one part touches authorization.
