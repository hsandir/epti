# Domain: RT - 3 Rules

### RT-01: Socket Authentication
- Severity: CRITICAL
- Verify: WebSocket connections require an auth token. Room join requires access verification.

### RT-02: Room Access Control
- Severity: HIGH
- Verify: Access verification runs before joining a realtime room.

### RT-03: State Consistency
- Severity: MEDIUM
- Verify: Realtime document state and persistence state are checked for divergence.
