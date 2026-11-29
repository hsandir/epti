# Enterprise Phase Transition Inspection

EPTI helps engineers review a change and decide whether a user journey is ready to try. It includes seven Claude Code skills and 119 audit rules across 22 engineering domains.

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

## Optional session measurements

[EPTI-Context](https://github.com/hsandir/epti/releases/tag/epti-context-v0.2.0-dev.1) is a separate local plugin. Install it from the linked release to report token usage and compaction history for a session file you select. The engineering review plugin works independently.

[Privacy notice](https://github.com/hsandir/epti/blob/v2/PRIVACY.md) and [MIT license](LICENSE).
