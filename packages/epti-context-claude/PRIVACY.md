# Context data and privacy

The report opens explicitly selected session files or a source supplied by an authorized host adapter. The default Markdown report reads the current session and checks up to 32 recent candidates within the same project on the same host. Codex uses the local thread index. Claude examines only the project folder. Each additional file must match the project and session identity. Explicit selection limits the report to the requested file or session. Processing is local. No transcript or settings are written.

The normal report writes a redacted Markdown file under the local temporary directory and returns its link. The file remains there until the user or operating system removes it. Explicit JSON and text output stay on stdout. Matching repeated content uses local digests that are omitted from the report.

The report shows numeric measurements, status and local references. The host can retain a tool response and send it to the model. A redirected output has an unknown recipient and stays redacted. Private attachment names, paths, message bodies and command output are excluded. A cursor grants no access. Selecting the source again rechecks its binding.

The automatic SessionStart path is disabled on both hosts. The compatibility command with no arguments exits silently without reading stdin or opening the transcript.

Continuity is optional and read-only. A task ID, projection file, environment setting or imported document cannot grant access to task records. Without an authorized provider, the explicit report still works.
