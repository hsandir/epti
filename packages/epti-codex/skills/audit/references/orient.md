# Domain: ORIENT - Ticket Orientation - 4 Rules

### ORIENT-01: Ticket Inventory Read-Before-Create
- Severity: CRITICAL (promoted to BLOCKING when the proposed work overlaps an active or paused program).
- When: Every new ticket file created in any directory named `tickets` anywhere in the repository - under a global tickets tree, an app-local tickets tree, a feature-isolated subtree, or a brand-new tickets folder. Discovery is structural (directory named `tickets`), not path-based. Also applies on every new program prefix introduced, every rename, or every re-scope of an existing ticket.
- Rule: Before creating a new ticket file, the author regenerates the active index, reads the master index entry point and program summary to verify no active or paused program covers the same outcome, searches the active index for keywords in the proposed title, verifies no architecture document already specifies the concern, and verifies the new ticket is not blocked by a gate documented in the dependency graph. A ticket created without this orientation sweep is a CRITICAL finding; a ticket that duplicates an active or paused program is a BLOCKING finding and must be merged into the existing program rather than committed as a parallel initiative.
- Verify:
  - The change set that adds a new ticket includes the regenerated active index.
  - The new ticket's summary or "Related" field references the pre-existing tickets and architecture documents consulted during orientation.
  - If the new ticket introduces a new program prefix, the program summary is updated in the same change.
  - If the new ticket is downstream of a gated program, the dependency graph reflects the relationship.
- Failure patterns:
  - New ticket added with no entry in the regenerated active index.
  - New ticket covers the same outcome as an existing active or paused program.
  - New ticket contradicts a locked architectural decision without explicit approval.
  - New ticket proposed for a phase that is gated by an unresolved spike or research ticket.
  - New ticket uses a program prefix that collides with an existing program's prefix.
- Remediation:
  - If orientation was skipped: regenerate the index, read the required files, reconcile the new ticket against the findings, and either merge into an existing program, rename to a non-colliding prefix, or cancel and move the work into the existing program's backlog.
  - If the duplicate shipped: apply the QUAL-04 remediation protocol.
- Evidence: the change set description cites existing programs and architecture documents consulted during orientation, and which gates were checked.
- Automation: an index-build tool regenerates the active index idempotently. A pre-merge gate should fail any change that adds a ticket without updating the index.

### ORIENT-02: Program Master Ticket Required
- Severity: HIGH (promoted to CRITICAL when the program ships to production without a master record of phases, gates, and architectural decisions).
- When: Any initiative that produces three or more tickets, spans multiple engineers or sessions, or crosses application boundaries.
- Rule: Every program has a master ticket listing phases, gates, and locked architectural decisions. Phase tickets link back to the master. The master appears in the program summary with a one-paragraph status. Sub-phase tickets that pre-date the master are retrofitted with a master reference in the "Parent" header field.
- Verify:
  - For every program section in the program summary, a master ticket exists and is linked.
  - For every phase ticket, the "Parent" header points at the master.
  - The master ticket lists every sub-phase with status.
- Failure patterns:
  - Program with five or more sub-phase tickets and no master.
  - Phase ticket with no "Parent" field.
  - Master ticket omitting phases shipped in other tickets.
- Remediation: create the master, link every phase, update the program summary.

### ORIENT-03: Architecture Doc Consultation
- Severity: HIGH (promoted to CRITICAL when the new ticket contradicts a locked architectural decision).
- When: Every new ticket that touches a concern listed in the architecture map.
- Rule: Before authoring a new ticket, consult the relevant architecture documents listed in the architecture map. If the proposed work contradicts a locked decision, surface the contradiction before writing the ticket body. If a deviation is approved, the ticket documents the deviation explicitly and the architecture document is updated in the same change set.
- Verify:
  - New ticket's "Related" field names the relevant architecture documents.
  - Proposed approach matches the locked decision, or deviation is explicitly called out and approved.
- Failure patterns:
  - New ticket re-inventing a pattern already documented in architecture.
  - New ticket using an incrementing primary key where the architecture specifies UUIDs.
  - New ticket introducing direct database calls in a route handler where the architecture specifies a data access layer.
- Remediation: rewrite the ticket to honor the locked decision, or update the architecture document with approval.

### ORIENT-04: Full-Read Audit Discipline
- Severity: CRITICAL - non-skippable, non-shortcut-able.
- When: Every full-read audit pass triggered by the user. Also applies when the reviewer is tempted to shortcut because the file is long, the repository is slow, or the context window is tight.
- Rule: When a full-read audit is requested, the reviewer MUST:
  1. Read the ticket file end-to-end via the read tool with no offset or limit parameter. A short ticket reads in one call; larger tickets read via sequential non-overlapping reads that together cover every line.
  2. Read every file the ticket references - other tickets, spec documents, wireframes, schema sections, migration scripts, route files, components, test files, memory files - in full.
  3. NOT substitute search, glob, directory listing, or any other systematic search for the reading obligation. Metadata commands may enumerate what to read (building the list of referenced files), but the verdict must come from the contents of the files themselves.
  4. Run every relevant domain from the trigger matrix in `index.md` on each file opened during the audit.
  5. Record the audit decision with a one-line evidence summary naming the specific lines or sections that justified the decision.
  6. Log any gap between the ticket's stated deliverable and the actual code. No gap may be left undocumented.
- Banned shortcuts:
  - "The schema has a model, so the phase shipped." The model could be empty or orphaned. Read the model body.
  - "The directory listing shows files matching the plan." The files could be stubs. Read them.
  - "The directory exists, so that phase is done." Existence is not correctness.
  - "The ticket is long and context is tight, I'll read the first portion." Break into multiple reads, not a partial read.
  - "The tool says matches exist, so it is implemented." Each match could be dead code. Read the call sites.
  - "Another session already reviewed this." Re-read unless an explicit completed row with line-range evidence exists.
- Evidence required for any verdict:
  - The specific file(s) read, with line ranges.
  - For each claimed deliverable, a sentence citing which lines in which file implement it.
  - For any claimed shipped model, route, or component, the line range that proves it is non-stub, non-empty production code.
- Enforcement:
  - If the reviewer catches itself about to emit a verdict without full reads, it MUST stop, state so, and either do the full reads or revert the prior verdict.
  - A verdict issued without the above evidence is automatically reverted.
  - The reviewer must never mark an item COMPLETE based on the existence of files or models alone.
- Related: QUAL-03 Read-Before-Act (applies to editing). SCC-11.1 Reverse Traceability (mandates full-read verification for orphan detection). SCC-12 No Deferral Mandate (prohibits accepting a status unverified).
