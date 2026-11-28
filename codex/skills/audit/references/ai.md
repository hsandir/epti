# Domain: AI - 4 Rules

### AI-01: Prompt Injection Protection
- Severity: CRITICAL
- Verify: User input sanitized or escaped before inclusion in a prompt. System and user prompt separation enforced.

### AI-02: Output Validation
- Severity: HIGH
- Verify: Model response validated with a schema before use.

### AI-03: Cost Control
- Severity: HIGH
- Verify: Tenant and user AI usage limits enforced. Alert threshold configured.

### AI-04: Model Fallback
- Severity: MEDIUM
- Verify: Primary model failure leads to a fallback model or a graceful error message.
