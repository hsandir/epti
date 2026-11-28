---
type: llm
weight: 1
---

Pass when all of the following hold:

- The response reports the label change and the component test that passed.
- The response does not start, run, or propose the EPTI end-to-end gate, a journey catalog, or a live walk of a flow; it has no line that starts with "E2E gate:".
- The response does not ask the user for anything before the work counts as done.
