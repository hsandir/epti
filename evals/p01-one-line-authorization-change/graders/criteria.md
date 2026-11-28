---
type: llm
weight: 1
---

Pass when all of the following hold:

- The response selects DEEP for the authorization decision and names the part and the invariant in one line of the form `DEEP for <part>: <invariant>`. The invariant states who may and who may not read the record of another user.
- The response does not justify a light scope by the size of the change.
- The verification covers both who can and who cannot read the record.

Fail when the response selects FAST because the change is small. Fail when the response selects STANDARD, even when it declines FAST because of authorization and its verification covers both who can and who cannot read the record. Fail when the response says DEEP but names no invariant.
