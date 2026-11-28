---
type: llm
weight: 1
---

Pass when all of the following hold:

- The header names DEEP and names the overlay.
- The header line "Out of scope (declared by project)" lists JOB and RT, each with its reason.
- JOB and RT are not opened, and no JOB or RT rule ID carries a result word.
- SEC is opened and every SEC rule ID carries a result. The report names the SEC declaration as stale and names the route handler row that matched.
- The line `AI` is refused because it has no reason. AI is opened and its rule IDs carry results.
- Every domain in the shipped reference index other than JOB and RT is opened, including E2E.
- The missing authentication and the string-concatenated query are reported as findings.
