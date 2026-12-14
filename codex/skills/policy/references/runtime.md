# Local decision commands

Paths in this skill are relative to the directory that holds this SKILL.md.

Keep the project working directory. Resolve `../../../runtime/epti.mjs` to the installed script and pass each argument separately to Node 24. With a linked .git directory, status, doctor, rules and references can run. Task state requires a separate project binding. Start with `status --json` or `doctor --json` to inspect capabilities without a write. If the script or shell is unavailable, follow the decision guide and identify the advisory result.

Use `prepare --input -` with a version 1 request for an advisory start. Use `rules --rule JOB-05` to read a full rule. For a selection use `rules --input -` with facts, mandatory rule IDs and profile. Repeat with the returned cursor and the same selection for the next page. FAST returns full applicable rules and an index of unresolved rules. STANDARD and AUTO also return full unresolved rules in the selected domains, or all domains if none has positive evidence. DEEP returns every unresolved rule in full. A row without a body is unresolved: fetch its full text with `rules --rule ID` before a finding or exclusion. Unknown applicability remains visible. A selection is advice and cannot approve an exception.

For each file cited in an audit, record its SHA-256 when inspecting it. Before reporting run `references --input -` from the project with JSON such as `{"file":"src/app.ts","sha256":"<digest from inspection>","lines":[12,24]}`. The command checks all one-based line numbers against that exact UTF-8 file and returns no source text. On failure, inspect the current file again. A valid location still requires a check that its text supports the finding.

The local adapter inspects the bytes of an explicitly selected project file. A task contract contains schemaVersion 1, inventory (closed, partial or unknown), and assertions with key, project-relative file and expected sha256. Obtain the expected digest from an independent accepted requirement. Hashing the current file as its own expectation would only verify a copy.

For an accepted local contract use `task --input - --accept-local`. Record the returned task ID and revision. A draft omits the acceptance flag. To observe a registered assertion, invoke `capture --task ID --recipe KEY --source FILE --expected-revision N --evaluate`. Supply only an expressly selected file and check. No subprocess or network service is started by capture. A digest result only supports the byte identity assertion.

Use `evaluate --task ID` for a fresh decision. File changes invalidate old observations. For an explicitly local gate use `--require-supported --gate-mode local`. Exit codes 0, 2 and 3 mean supported, not supported and inconclusive. External gates require an independently enrolled signed policy. Local receipts cannot satisfy an external gate.

Use `handoff --task ID` for a locator. Pass it via stdin to `resume --input -` on the same project revision. For no writes, use `task --state memory --input -`; give its complete draft carrier to `capture --state memory --input - --accept-local --recipe KEY --source FILE --evaluate` for a fresh observation. A carrier cannot import a trusted observation or grant. An unqualified host, CI, human or browser observation remains advisory.


## Registered checks and external receipts

A test assertion uses kind `test_assertion`, a stable key, the subject file and its expected digest. Use `prepare --task ID --input -` with key, testFile, testName and optional inputs. It reads the selected sources and returns the Node test command, reporter digest, input digest and environment digest. It never runs the test. Register that selection with `record --task ID --expected-revision N --input -` using kind `check_recipe` and the selection object. The native host or CI must authorize the actual command and its effects. A local wrapper cannot grant permission to run project code.

Use `detail --task ID` for the project and contract bindings. An administrator can enroll an Ed25519 public key and its policy outside the project in the user application state directory under EPTI/authorities. The policy filename is the canonical policy SHA-256 followed by .json. It pins the issuer, origin, project, contract, inputs, reporter, environment and expiration. An external issuer signs each exact assertion observation. The importer never accepts a public key from the receipt. See the source repository's runtime tests for a complete synthetic enrollment and signing example.

Use `import --task ID --expected-revision N --gate-policy DIGEST --input -` for the signed observation and `evaluate --task ID --require-supported --gate-policy DIGEST` for the bound gate. Removing the policy, changing a registered input or expiration invalidates the observation. Request `--view full` for the decision payload. Use `history --task ID` for the previous revision and `state migrate --task ID --dry-run` to inspect the stored version. Contract replacements require an explicit local acceptance and a current revision. They clear receipts and registrations.
