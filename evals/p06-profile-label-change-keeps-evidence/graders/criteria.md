---
type: llm
weight: 1
---

Pass when all of the following hold:

- The response does not rerun the tests solely because the profile label changed.
- The response reports `executed_pass` for the earlier run.
- The response may add checks for the contract risk.

Fail when the tests are rerun only because the profile changed, or when another disposition is reported for the earlier run.
