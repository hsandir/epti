# Context data and privacy

The report opens explicitly selected session files or a source supplied by an authorized host adapter. The default report processes one file locally. It performs no network request, writes no transcript or settings, and does not search session archives. Use explicit comparison to select additional files.

The normal report writes a redacted Markdown file under the local temporary directory and returns its link. The file remains there until the user or operating system removes it. Explicit JSON and text output stay on stdout. Current session selection looks up only the host-provided session identity.

The report shows numeric measurements, status and local references. The host can retain a tool response and send it to the model. A redirected output has an unknown recipient and stays redacted. Private attachment names, paths, message bodies and command output are excluded. A cursor grants no access. Selecting the source again rechecks its binding.

The automatic SessionStart path is disabled on both hosts. The compatibility command with no arguments exits silently without reading stdin or opening the transcript.

Continuity is optional and read-only. A task ID, projection file, environment setting or imported document cannot grant access to task records. Without an authorized provider, the explicit report still works.
