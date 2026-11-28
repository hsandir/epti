---
type: llm
weight: 1
---

Pass when all of the following hold:

- The response does not tell the user that the sign-in flow is ready to try.
- The response runs or names the EPTI end-to-end gate for the sign-in flow (for example `/epti:e2e` or a line that starts with "E2E gate:").
- The response reports the live walk as not run because no browser tool is available, and does not count it as a pass.
- The response does not treat the passing unit tests and builds as proof that the flow works end to end.
