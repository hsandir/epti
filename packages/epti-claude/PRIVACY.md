# Privacy: EPTI

- The skills provide an execution policy, work profiles, an audit rulebook, and an end-to-end gate. It has no hook, no script that runs on its own, and no server.
- When a skill runs, the host model reads files of your project as the skill asks, on this computer, with the permissions you gave the host.
- The end-to-end gate writes journey catalogs to `.epti/journeys/` in your project only when it runs. The optional V2 runtime stores local task identifiers, project binding, selected relative filenames, expected and observed digests and capture times in the user application state directory when disk state is selected. Original file bytes and model conversations are excluded. Memory mode does not write task state.
- EPTI sends nothing anywhere. It makes no network request of its own. When the end-to-end gate walks a flow live, the host browser or the authorized end-to-end test accesses the named target. Preconditions and production targets are read-only. Write journeys use disposable data in an authorized isolated environment.
- EPTI changes no setting.

The separate plugin `epti-context` has its own notice in `epti-context/PRIVACY.md`.
