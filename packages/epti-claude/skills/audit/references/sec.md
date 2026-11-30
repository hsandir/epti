# Domain: SEC - Security - 10 Rules

### SEC-01: Auth Wrapper Required
- Severity: CRITICAL
- When: Any route handler.
- Verify: Every route handler wrapped with an authentication guard.
- Exceptions: Health checks and public share endpoints - must be rate-limited.

### SEC-02: Data Access Boundary
- Severity: CRITICAL for a demonstrated bypass of authorization or tenant isolation.
- When: A handler reads or writes protected data.
- Verify: Follow the call to the actual permission and tenant checks. A direct database call can satisfy this rule when it enforces the required boundary. Report missing evidence as inconclusive.
- A repository layer is an architecture requirement only where the project requires it. Report a missing layer separately under that project rule at its stated severity.
- Related: DATA-03.

### SEC-03: Input Validation
- Severity: HIGH
- When: Any handler receiving a request body or params.
- Verify: A validation schema validates input before processing.
- Failure patterns: Destructuring untrusted request data without validation.

### SEC-04: Secret Exposure
- Severity: CRITICAL
- When: Environment files or build configuration change.
- Verify: No API keys, tokens, or signing secrets in any client-exposed variable namespace. Only public client identifiers and public DSNs allowed.

### SEC-05: Server / Client Boundary
- Severity: HIGH
- When: Client-rendered files change.
- Verify: No server-only imports (database client, filesystem, cryptographic modules) in client components.

### SEC-06: Rate Limiting
- Severity: HIGH
- When: Public endpoints, AI endpoints, mutation endpoints.
- Verify: Rate limit applied with an appropriate window and limit.

### SEC-07: File Upload Validation
- Severity: MEDIUM
- When: Upload endpoint changed.
- Verify: Server-side MIME type check and file size limit enforced.

### SEC-08: Token and Key Rotation
- Severity: MEDIUM
- When: Auth or encryption code changed.
- Verify: A rotation mechanism exists for OAuth tokens and encryption keys.

### SEC-09: Session Security
- Severity: MEDIUM
- Verify: Cookie flags set to HttpOnly, Secure, and SameSite; CSRF token on forms.

### SEC-10: Cross-Site Scripting Prevention
- Severity: HIGH
- Verify: Every raw HTML injection site preceded by a trusted sanitizer call.
