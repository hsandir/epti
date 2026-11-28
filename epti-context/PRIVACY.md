# Privacy: EPTI context

- It reads local files only: the hook input the host passes, and the session transcript files of the current project on this computer.
- From those files it keeps the model identifier, token counts, compaction numbers, time stamps, attachment sizes, file paths of attached instruction files, and skill and hook names. It never keeps, prints, or sends message text.
- It stores nothing. It writes no file and keeps no record between runs.
- The script makes no network requests. Claude Code adds a printed SessionStart warning to model context. That warning contains compaction counts, token usage and the report command. A requested report can also expose local instruction paths and skill names to the host.
- It changes no setting.
