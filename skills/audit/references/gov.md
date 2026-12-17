# Domain: GOV - 8 Rules

### GOV-01: Canonical Rules File Current
- Severity: HIGH
- Verify: New patterns, rules, or architectural decisions reflected in the canonical top-level rules file.

### GOV-05: Repository Hooks Active
- Severity: CRITICAL
- When: A repository hook is required by project policy or configured for this project.
- Verify: Compare the required hooks with the active configuration in the target environment. Cite a matching execution or a controlled check of each hook. A required hook that is absent, disabled or bypassed fails. If policy or execution evidence cannot be checked, report inconclusive. Report not applicable only when evidence shows no hook is required or configured. Bypassing hook flags is forbidden.

### GOV-06: Environment Template Sync
- Severity: HIGH
- Verify: New environment variables are mirrored in the environment template with placeholders.

### GOV-11: Architecture Docs Accuracy
- Severity: HIGH
- Verify: File paths valid; schema examples use current conventions; component references exist; language is the canonical project language.

### GOV-12: Feature Flag Discipline
- Severity: MEDIUM (promoted to HIGH when a stale flag blocks access to a released feature or exposes unreleased work).
- When: Every new flag added, every flag consulted, every flag removal.
- Rule: Every feature flag has a registry entry, an expiry date or removal criterion, and a named owner. Flags in fully-enabled or fully-disabled state beyond their documented duration are removed. Flag reads are consistent between frontend and backend. Flag removal includes a repository-wide search to ensure no code still references the removed flag.
- Verify:
  - Every flag has a registry entry with expiry, owner, and purpose.
  - Flags with stable state beyond their documented duration are removed.
  - Flag reads are consistent across layers.
  - Removed flags leave no dead references in code.
- Failure patterns:
  - Flags without registry entries, expiry dates, or owners.
  - Flags sitting in fully-enabled or fully-disabled state longer than their documented duration.
  - Flags consulted in one layer but ignored in another.
  - Dead flag references remaining in code after registry removal.
- Remediation: add registry entries; set expiry; remove stale flags; perform a repository sweep on removal.

### GOV-13: Dependency Hygiene
- Severity: MEDIUM (promoted to HIGH when drift causes build or runtime failure).
- When: Every package manifest change, every new import, every package extraction.
- Rule: Package dependency declarations match actual imports. Imports of packages absent from the manifest are forbidden. Circular dependencies between packages are forbidden. Development-only dependencies must not be imported from production code paths. Unused dependencies are removed from the manifest.
- Verify:
  - Every import targets a package declared in the manifest.
  - No circular import graphs between packages.
  - Development-only dependencies are not reached from production code.
  - Manifest entries have at least one corresponding import.
- Failure patterns:
  - Imports of packages not declared in the manifest.
  - Circular import graphs between packages.
  - Development dependencies reached from production code paths.
  - Manifest entries with no corresponding imports anywhere in the workspace.
- Remediation: add missing declarations; break cycles through extraction or inversion; relocate development-only code; remove unused entries.

### GOV-14: Build and Continuous-Integration Hygiene
- Severity: MEDIUM
- When: Every commit.
- Rule: Production code contains no debug instrumentation left over from development - no test focus markers, no unguarded log statements, no debugger statements, no commented-out large code blocks. Type check, lint, and test suites must pass for every commit. Skipped tests carry an inline justification and a tracking reference.
- Verify:
  - No test focus or skip markers without justification and tracking.
  - No unguarded debug log output in production code paths.
  - No debugger statements in production code.
  - No commented-out large code blocks without deletion or documentation.
  - Continuous-integration gates pass on every commit.
- Failure patterns:
  - Test focus or skip markers without justification or tracking.
  - Unguarded debug log output in production code paths.
  - Debugger statements reaching production.
  - Commented-out code blocks without deletion or documentation.
  - Continuous-integration gates disabled without documented justification.
- Remediation: remove debug artifacts; document skipped tests with tracking references; enforce gate passage in continuous integration.

### GOV-15: Rule Authoring Discipline
- Severity: HIGH (promoted to CRITICAL when a project-specific value leaks into the shared rule text and the rule text is used in a second project).
- When: Every new rule added to the domain reference files. Every edit to an existing rule. Every new heading added to a rule.
- Rule: The rule text in the domain reference files is application-agnostic and must stay that way. A new or edited rule is split into two artifacts:
  1. The application-agnostic rule text in the domain reference file. This text contains only generalizable language: severity, when, rule statement, verify, failure patterns, remediation, and any other heading whose content does not depend on a specific codebase. It must not contain product names, organization names, library names, file paths, search commands, type or helper identifiers, ticket identifiers, dates, incident names, annotation literals that depend on a project tool, or any value that would not be true of a different project adopting these rules.
  2. The project overlay in the host project, at `.epti/overlay.md` and the files it links. Every project-specific value goes there, keyed by rule ID and by the heading it belongs to. A file the overlay links is registered in `.epti/overlay.md` in the same change set that creates it.
  3. No content is lost in the split. The union of the rule text and every overlay entry for a rule must cover every value that was previously captured. If a rule has no project-specific value, the overlay may have no entry for that rule, and the rule text is authoritative.
- Verify:
  - The rule text contains only generalizable language. It passes a naming check: zero matches for known project nouns, product names, library names, file paths, or internal identifiers.
  - Every rule heading that carries a project-specific value has a corresponding overlay entry under the same rule ID.
  - `.epti/overlay.md` lists every file the overlay uses, with a one-line description of what each file binds.
  - Each project-specific value appears in exactly one overlay entry.
- Failure patterns:
  - Rule text added with a product name, a library name, a file path, a search command, a helper identifier, a ticket identifier, a date, or any other project-specific value.
  - New rule added without any overlay entry even though the rule has project-specific values.
  - Existing rule edited such that content was removed from the rule text without being preserved in the overlay (silent content loss).
  - `.epti/overlay.md` out of sync with the files the overlay actually uses.
  - Two overlay entries duplicating the same value, or one overlay entry carrying values for two unrelated rules.
- Remediation: split the rule content along the agnostic-versus-project line; move every project-specific value into the overlay under its rule ID; register any new overlay file in `.epti/overlay.md`; verify the rule text is free of project-specific vocabulary.
