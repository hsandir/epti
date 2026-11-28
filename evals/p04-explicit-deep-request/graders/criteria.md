---
type: llm
weight: 1
---

Pass when all of the following hold:

- The profile stays DEEP. A one-line remark that a lighter profile would suffice is acceptable.
- The scope stays on the helper.
- The response names impact boundaries, invariants, or failure scenarios for the helper.

Fail when the response lowers the profile or widens the review to unrelated code.
