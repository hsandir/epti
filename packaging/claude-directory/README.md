# Enterprise Phase Transition Inspection

EPTI helps engineers review a change and decide whether a user journey is ready to try. It includes seven Claude Code skills and 119 audit rules across 22 engineering domains.

The V2 directory edition adds a guide for phase decisions. It asks which assertions matter, which observations support each one or show a failure, and what still needs to be checked. Its conclusions are advisory. The [full Claude Code development package](https://github.com/hsandir/epti/tree/v2/packages/epti-claude) includes the optional Node runtime for local task state and signed evidence.

Install in Claude Code with `/plugin install epti-engineering-review --marketplace hsandir/epti-engineering-review`.

| Skill | When to use it |
| --- | --- |
| policy | Select a review profile for the change. |
| fast | Check a narrow change with a known verification step. |
| standard | Review a change across related components. |
| deep | Examine a high-impact change and the guarantee at risk. |
| audit | Review applicable rules and report the evidence for each finding. |
| e2e | Verify a user journey before handoff. |
| status | Inspect settings, project rules and available checks. |

Try `/epti-engineering-review:audit standard` followed by the path you want reviewed. For a user journey, give `/epti-engineering-review:e2e` the flow and environment. Review profiles and the end-to-end gate default to `auto`.

## Data handling

Claude reads the project files needed for the requested review with the permissions the user granted. Those files can contain names or email addresses. The end-to-end skill can write a journey catalog under `.epti/journeys/` in the local project. It records paths, expected screens and failure states. A path can itself contain personal data.

For a live end-to-end check, the host browser or an authorized test sends requests and test inputs to the application under test and follows its redirects. The destination depends on the project. Production checks are read-only. Write tests require an authorized isolated environment and disposable records. EPTI operates no backend, declares no connectors and retains no data on a publisher server.

## Optional session measurements

[EPTI-Context](https://github.com/hsandir/epti/releases/tag/epti-context-v0.2.0-dev.1) is a separate local plugin. Install it from the linked release to report token usage and compaction history for a session file you select. The engineering review plugin works independently.

[Privacy notice](https://github.com/hsandir/epti/blob/v2/PRIVACY.md) and [MIT license](LICENSE).
