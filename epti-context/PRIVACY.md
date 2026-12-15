# Context data and privacy

The report opens explicitly selected session files or a source supplied by an authorized host adapter. The default Markdown report reads one session. Project history, when requested or enabled by the host environment, checks up to 32 recent candidates within the same project on the same host. Codex uses the local thread index. Claude examines only the project folder. Each additional file must match the project and session identity. Explicit selection limits the report to the requested file or session. Processing is local. No transcript or settings are written.

The normal report writes a redacted Markdown file under the local temporary directory and returns its link. The next file-producing run removes expired managed reports after the configured retention period (default seven days). Zero days disables report files. The host may retain its own copy of the output. Explicit JSON and text output stay on stdout. Matching repeated content uses local digests that are omitted from the report.

The report shows numeric measurements, status and local references. The host can retain a tool response and send it to the model. A redirected output has an unknown recipient and stays redacted. Private attachment names, paths, message bodies and command output are excluded. A cursor grants no access. Selecting the source again rechecks its binding.

On Claude a SessionStart hook for compact reads only the final 1 MiB of the active local transcript and returns a terminal notice with numeric counts and a timestamp if available. It writes no file, sends no content to a service and adds no model instructions. Set `EPTI_CONTEXT_COMPACT_NOTICE=off` to disable it. The Codex hook is disabled. The compatibility command with no arguments exits silently without reading stdin or opening the transcript.

Continuity is optional and read-only. A task ID, projection file, environment setting or imported document cannot grant access to task records. Without an authorized provider, the explicit report still works.

For recorded requests, the local reader groups visible bytes from tool definitions and message blocks. Only category sizes and counts of previously seen message entries are reported. Raw arguments, messages and their identifiers are excluded.
