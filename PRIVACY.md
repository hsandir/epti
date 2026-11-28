# Privacy: EPTI

- EPTI is text that the host reads: an execution policy, work profiles, an audit rulebook, and an end-to-end gate. It has no hook, no script that runs on its own, and no server.
- When a skill runs, the host model reads files of your project as the skill asks, on this computer, with the permissions you gave the host.
- The end-to-end gate writes journey catalogs to `.epti/journeys/` in your project only when it runs. EPTI stores nothing else.
- EPTI sends nothing anywhere. It makes no network request of its own. When the end-to-end gate walks a flow live, it does so only through a browser tool the host already offers, against the target named for that flow, and its precondition probe only reads.
- EPTI changes no setting.

The separate plugin `epti-context` has its own notice in `epti-context/PRIVACY.md`.
