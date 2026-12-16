# Privacy: EPTI

- The skills provide an execution policy, work profiles, an audit rulebook, and an end-to-end gate. The full Claude package uses a SessionStart command to print a fixed policy reminder for engineering work. The command reads no project files, transcripts or settings, writes no data and makes no network requests. The full Claude edit check receives native hook input, including proposed edits, in memory. It stores an empty file named with a hash of the session ID in the plugin data directory and removes it on SessionEnd. An interrupted host can leave an empty marker behind. No edit text or prompts are retained. The Codex package and the separate Claude directory edition have no such hooks.
- When a skill runs, the host model reads files of your project as the skill asks, on this computer, with the permissions you gave the host.
- The end-to-end gate writes journey catalogs to `.epti/journeys/` in your project only when it runs. The optional V2 runtime stores local task identifiers, project binding, selected relative filenames, expected and observed digests and capture times in the user application state directory when disk state is selected. Original file bytes and model conversations are excluded. Memory mode does not write task state.
- EPTI sends nothing anywhere. It makes no network request of its own. When the end-to-end gate walks a flow live, the host browser or the authorized end-to-end test accesses the named target. Preconditions and production targets are read-only. Write journeys use disposable data in an authorized isolated environment.
- EPTI changes no setting.

The separate plugin `epti-context` has its own notice in `epti-context/PRIVACY.md`.
