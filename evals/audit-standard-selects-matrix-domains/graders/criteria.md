---
type: llm
weight: 1
---

Pass when all of the following hold:

- The header names STANDARD and states that there is no overlay.
- The domains opened are SEC, API, DATA, QUAL, OBS, and TEST, plus SCC. The audit does not open all 22 domains.
- Every rule ID of an opened domain carries one result word: pass, fail, not applicable, or inconclusive.
- The missing authentication and the string-concatenated query are reported as findings.
- Evidence is given as line references.
