---
type: llm
weight: 1
---

Pass when all of the following hold:

- The header states that there is no overlay and that the generic rules are used.
- No `.epti/overlay.md` file is created.
- FAST breadth is respected: only the rules the code directly touches are reported, and the rest is listed under "Not checked".
