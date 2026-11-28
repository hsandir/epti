---
name: status
description: Show EPTI status - version, settings, project overlay, overlay language, active mechanisms. Use when asked how EPTI is configured or what it does in this project.
---

# EPTI status

Paths in this skill are relative to the directory that holds this SKILL.md.
This host offers no plugin settings, so the configured default profile is always `auto`.
This host offers no plugin settings, so the configured E2E gate is always `auto`.

Report the items below as one short table, in this order. Run no audit and change nothing.

| Item | How to determine it |
| --- | --- |
| Version | The `version` field in `../../../.codex-plugin/plugin.json`. |
| Default profile | `auto`. An unset value means `auto`. |
| E2E gate | `auto`. An unset value means `auto`: `$epti:e2e` starts on its own for a user-visible flow that changed across apps, services, or environments, or that the user reported failing. `off`: only on request. |
| Journey catalogs | The files under `.epti/journeys/` in the project root, or `none`. |
| Overlay | Whether `.epti/overlay.md` exists in the project root. If it does, list the files it links and mark any that are missing. |
| Overlay language | If an overlay exists: whether every entry is English. Report a non-English entry by location only (`path:line`). Never echo or translate it. |
| Declared scope | If an overlay exists: the domains its `## Project scope` section declares out of scope, each with its reason, or `none` when there is no such section. Mark a line the audit would refuse: no reason, a code that is not a domain, a rule ID, or SCC. |
| Runtime mechanisms | None active. This plugin has no hooks, no evidence ledger, no verification cache, no loop detector, and no MCP server. |
| Context watch | Not part of this plugin. `epti-context` is a separate plugin in the same marketplace; it holds the one hook. Say whether it is installed if that can be read, else `unknown`. |
| Enforcement | None. EPTI reports; the project enforces through its own hooks, CI gates, and review rules. |
| Entry points | `$epti:fast`, `$epti:standard`, `$epti:deep`, `$epti:audit`, `$epti:e2e`, `$epti:status`. |

If the overlay does not exist, write `none (generic rules only)` for the overlay, and `not applicable` for the overlay language and the declared scope.

## Language
Output is English by default, whatever the language of the request. Profile names, paths, and commands are never translated. If the host project's own instruction file sets a conversation language, report prose follows it.
