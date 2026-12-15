# Enterprise Phase Transition Inspection

Use EPTI before handing a change to another engineer. It selects relevant checks from 119 rules across 22 domains, links findings to evidence, and identifies work that still needs verification.

The full Claude package adds a short policy reminder when a session starts or resumes and after compaction. For engineering work it requests the policy before the first action.

Try a change where a sender can retry a webhook. In Codex, ask `$epti:audit Review my diff for duplicate writes on retry.` In Claude Code, ask `/epti:audit Review my diff for duplicate writes on retry.` Look for the affected rule, the code that handles the second delivery and the evidence for the result. Use the E2E skill to check whether the full journey ran.

**Available directly from GitHub. The official Claude and Codex stores do not list this development build.** Choose your host in the [two-command install guide](https://github.com/hsandir/epti/tree/v2#install).

To install both plugins on Windows, extract the [Claude bundle](https://github.com/hsandir/epti/releases/tag/v2-dev-2026-12-15) and run `Install-Claude.cmd`. Start a new session and enter `/epti:status` or `/epti-context:context`.

Node 24 enables the optional local runtime. From your project, use Node with the absolute path to the installed runtime/epti.mjs and the status command. The runtime guide under skills/policy/references documents prepare, rules, local acceptance, capture, evaluate, handoff, resume and memory mode.

The built-in file digest adapter checks byte identity. External execution grants, browser and CI evidence require a qualified adapter. The skill fallback reports advisory observations. Local state stores project bindings, assertion keys, project-relative paths, digests and times under the user application state directory. File contents and tool output are excluded. Uninstalling a plugin does not erase local evidence history. See PRIVACY.md for details.
