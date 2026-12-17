# EPTI audit reference index

Read this file first. Then open only the domain files the profile selects. A domain is reported only after its file was opened in the current task; auditing from memory is not allowed.

## Severity levels

| Level | Meaning | Expected handling |
| --- | --- | --- |
| CRITICAL | Security vulnerability, data leak, authorization bypass. | Must be fixed before merge. Report it as blocking. |
| HIGH | Significant risk, broken pattern, missing protection. | Fix in the current phase; do not defer. |
| MEDIUM | Quality issue, missing enhancement. | Fix, or defer with a stated justification. |
| LOW | Hygiene, nice to have. | Deferral allowed. |

Each rule states its own severity in its domain file. The plugin reports; enforcement (hooks, CI gates, review rules) belongs to the project.

## Profile breadth

| Profile | Domains opened | Rules reported |
| --- | --- | --- |
| FAST | Only the trigger-matrix domains that hold a rule the change directly touches. | Only those rules, plus project-mandatory checks from the overlay. Everything else is listed under "Not checked". |
| STANDARD | Every trigger-matrix domain for the change types involved. | Every rule ID in those domains, explicitly. |
| DEEP, named in the request | All 22 domains, except domains the project declared out of scope (see "Project scope"). | Every rule ID in those domains, as pass, fail, or not applicable with a one-line reason. |
| DEEP, chosen by AUTO | Every trigger-matrix domain for the change types involved, plus the domains that hold the named invariant. | Every rule ID in those domains, as pass, fail, or not applicable with a one-line reason. Everything else is listed under "Not checked". |

Every profile is scoped to the named target. DEEP is depth on the target, not an audit of unrelated areas.

## Domain files

| File | Domain | Rules |
| --- | --- | --- |
| `g.md` | G - global code quality | 7 |
| `sec.md` | SEC - security | 10 |
| `data.md` | DATA - data access and integrity | 8 |
| `api.md` | API - API contracts | 6 |
| `perf.md` | PERF - performance | 4 |
| `rel.md` | REL - reliability | 3 |
| `obs.md` | OBS - observability | 4 |
| `ux.md` | UX - user experience | 5 |
| `comp.md` | COMP - compliance | 6 |
| `int.md` | INT - external integrations | 3 |
| `ai.md` | AI - AI and LLM use | 4 |
| `rt.md` | RT - real-time channels | 3 |
| `job.md` | JOB - scheduled and background jobs | 5 |
| `db.md` | DB - database schema and migrations | 4 |
| `test.md` | TEST - testing | 9 |
| `gov.md` | GOV - governance | 8 |
| `qual.md` | QUAL - implementation quality | 6 |
| `scc.md` | SCC - spec-to-code coverage | 14 |
| `drift.md` | DRIFT - schema and code consistency (pointer to DATA-08) | 0 |
| `bound.md` | BOUND - workspace and package boundary | 2 |
| `orient.md` | ORIENT - ticket orientation | 4 |
| `e2e.md` | E2E - end-to-end delivery of a user-visible flow | 4 |

Total: 119 rules in 22 files.

## Trigger matrix

| Change type | Domains |
| --- | --- |
| API route or handler | SEC, API, DATA, QUAL, OBS, TEST |
| Front-end component | UX, G, QUAL, DATA |
| Page or screen | UX, G, QUAL |
| User-visible flow across more than one app, service, or environment; a reported failure in a flow; a flow called ready to try | E2E, UX |
| Schema or migration | DB, DATA, DRIFT, TEST |
| Authentication or permission logic | SEC, COMP, DATA, TEST |
| Repository or service | G, DATA, OBS, QUAL |
| Scheduled or background job | JOB, DATA, OBS, TEST |
| AI or LLM call | AI, SEC |
| Real-time channel | RT, SEC |
| External integration | INT, REL, OBS, TEST |
| Compliance feature | COMP, DATA, OBS |
| Deletion, purge, expiry, or cleanup path | COMP, DATA, JOB, QUAL |
| Document export | SEC, COMP |
| Environment or configuration | SEC, REL, GOV |
| Cache read or write | PERF, DATA |
| Dependency manifest | GOV, BOUND |
| Cross-workspace import | BOUND |
| Feature flag | GOV |
| Build or CI configuration | GOV |
| Required or configured repository hook | GOV (GOV-05) |
| Unhandled enum or other implementation coverage gap | SCC, QUAL (QUAL-04) |
| Test file | TEST |
| Payment behavior, shared mutable state, database access, or a multi-step workflow | TEST |
| Client code renders untrusted content, exposes data, or crosses a server/client trust boundary | SEC |
| Any code file | SCC (always) |
| New ticket or work item | ORIENT |
| Rule authoring or edit | GOV (GOV-15) |
| Any deletion, removal, retirement, or archival | QUAL (QUAL-06) |

A change that matches several rows takes the union of their domains. The project overlay may add rows or domains; it may not remove any. A project scope declaration never removes a domain from a row that matches the change.

## Output format

```
EPTI audit | profile: <FAST|STANDARD|DEEP> | target: <target> | overlay: <path or none (generic rules only)>
Profile reason: <one line; only when AUTO selected the profile>
Domains opened: <list>
Out of scope (declared by project): <DOMAIN (reason); DOMAIN (reason), or "none">
Declarations not applied: <DOMAIN stale (matched row: <change type>); DOMAIN refused (<why>)>   (only when there is one)
Non-English text at: <path:line; path:line-line>   (only when the target or the overlay holds some)

File: <path>
| ID | Check | Result | Evidence |
| --- | --- | --- | --- |
| <rule ID> | <rule title> | <result> | <path:line, or command and exit status> |

Summary: <n> CRITICAL, <n> HIGH, <n> MEDIUM, <n> LOW
Findings: <rule ID> <severity> <path:line> <one line>   (most severe first; "none" if there are none)
Not checked: <domains or rules outside the profile breadth, or "none">
```

Result words:

- `pass` - the rule was checked and holds. Evidence is required.
- `fail` - the rule was checked and does not hold. The summary counts each `fail` under the severity of its rule.
- `not applicable` - the rule cannot apply to this target. Give a one-line reason in the evidence column.
- `inconclusive` - the rule could not be evaluated. State what is missing. Never report it as `pass`.

## Overlay contract

A project may provide `.epti/overlay.md` in its root: an index that can link to further files. It holds project-mandatory checks, rule extensions keyed by rule ID, approved exceptions, additions to the DEEP trigger list, extra trigger-matrix rows, reporting requirements, and the project scope declaration. The plugin reads the overlay and never writes to it. When no overlay exists, the audit uses the generic rules only and says so in the header.

## Project scope

The overlay may hold one section headed `## Project scope`. It lists the domains that do not exist in the project, one per line, as a domain code and a one-line reason:

```
JOB: no scheduled or background jobs
RT: no real-time channels
```

| Case | Effect |
| --- | --- |
| No such section | Every domain is in scope. |
| Declared domain that no trigger-matrix row for the change selects | The domain is not opened and none of its rules is reported. It is listed with its reason on the header line "Out of scope (declared by project)", at every profile, and is not repeated under "Not checked". |
| Declared domain that a trigger-matrix row for the change selects | The declaration is stale. The domain is opened and checked as if it had not been declared, and the header line "Declarations not applied" names the domain and the row that matched. |
| Line without a reason, a code that is not in the domain file table, a rule ID, or SCC | The declaration is refused. The domain stays in scope, and "Declarations not applied" names the line and why. |

Rows that the overlay adds to the trigger matrix count as rows here. A declaration states a fact about the project, not a preference about one change. Its only effect on breadth is in a DEEP audit named in the request, the one breadth that opens every domain. FAST, STANDARD, and DEEP chosen by AUTO open no domain beyond the "Profile breadth" table: the trigger-matrix domains for the change, plus, for DEEP chosen by AUTO, the domains that hold the named invariant. A matching row always wins. SCC and project-mandatory checks are never out of scope. This is the only way a project narrows breadth, and the plugin never writes the declaration.

## Evidence

Cite evidence by reference: `path:line`, rule ID, command, exit status. Reproduce paths, identifiers, and commands verbatim as data. Do not quote prose from the audited source. Non-English text in an audited file or in the overlay is never copied or translated. Its location is always reported, on the header line "Non-English text at", as `path:line` or `path:line-line`.
