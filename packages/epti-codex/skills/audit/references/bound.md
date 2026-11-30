# Domain: BOUND - Workspace and Package Boundary - 2 Rules

### BOUND-01: Workspace Import Boundary
- Severity: CRITICAL (when imported code is part of another application's execution plane) or HIGH (when reaching into a not-yet-extracted shared module).
- When: Every new file in an application workspace, every import statement added or modified.
- Rule: Code in one application workspace must not import directly from another application workspace or from a root source tree outside declared shared package boundaries. Each application workspace is a hard boundary; cross-workspace collaboration happens through extracted packages or network contracts, never through direct file imports.
- Verify:
  - For each import in a file under an application workspace, the import target is the same workspace, a declared shared package, or an external third-party dependency.
  - Relative imports do not traverse out of the current workspace root.
  - Path alias imports resolve to the same workspace or a declared shared package.
  - Deep imports into subdirectories of another workspace are forbidden.
- Failure patterns:
  - Relative imports traversing out of the current workspace root.
  - Path aliases resolving to a workspace other than the importing file's workspace.
  - Deep imports into subdirectories of another workspace.
  - Package alias imports resolving to code physically located outside the declared package boundary.
- Remediation: extract the shared code into a dedicated package with a declared public API; update imports to use the package surface; never "temporarily" allow a cross-workspace import.

### BOUND-02: Package Export Surface
- Severity: HIGH (promoted to CRITICAL when deep imports cross into modules marked internal or private).
- When: Every new shared package, every import targeting a shared package.
- Rule: Every shared package exposes its public API through a single canonical export entry point. Consumers must not reach into package internals via deep imports. Internal modules not part of the public API are structurally separated from the public surface.
- Verify:
  - Each shared package has a declared entry point listing public exports explicitly.
  - Consumers import only from the canonical entry point, not from subpaths.
  - Internal modules are placed in a private subfolder or follow a naming convention indicating non-public status.
  - Test and fixture directories of a package are not reachable from external consumers.
- Failure patterns:
  - Imports targeting paths deeper than the declared package entry point.
  - Barrel files re-exporting helpers never intended to be public.
  - Consumers reaching into test, fixture, or internal directories of a package.
  - Packages without a declared public entry point.
- Remediation: add or update the package entry point to list public exports explicitly; relocate internal modules into a private subfolder or naming convention indicating non-public status; update consumers to use the sanctioned surface; refactor barrel files to remove accidental exposures.
