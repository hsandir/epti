# Domain: API - 6 Rules

### API-01: Response Contract
- Severity: HIGH
- Verify: Consistent response envelope - success flag, data, error with code and message.

### API-02: Error Handling
- Severity: HIGH
- Verify: Generic client error response; full details only in logs.

### API-03: Cache Headers
- Severity: MEDIUM
- Verify: GET endpoints return cache headers per policy.

### API-04: Idempotency Guard
- Severity: MEDIUM
- Verify: Write endpoints have duplicate protection - unique constraint or idempotency key.

### API-05: Backend Tier Check
- Severity: HIGH
- Verify: Backend checks tier before performing premium operations. Frontend-only tier gating is insufficient.

### API-06: Pagination
- Severity: MEDIUM
- Verify: Collection endpoints bound response size and provide stable pagination under the documented ordering. Check cursor or offset behavior at page boundaries and under concurrent writes.
