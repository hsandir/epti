# Domain: INT - 3 Rules

### INT-01: Webhook Signature Verification
- Severity: HIGH
- Verify: Incoming webhooks validated with HMAC or signature before processing.

### INT-02: External API Error Handling
- Severity: HIGH
- Verify: External API errors wrapped in a typed error class with structured logging.

### INT-03: Token Encryption
- Severity: HIGH
- Verify: OAuth refresh tokens encrypted at rest with an approved algorithm.
