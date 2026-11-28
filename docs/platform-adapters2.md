# EPTI Platform Adapters and Capability Boundaries

**Design revision:** 2.0-draft - **Documentation reviewed:** 2026-11-20
**Status:** Proposed integration design. No adapter was installed or exercised.

## 1. Integration decision

Use a common policy/evidence core with separately qualified host adapters. Instructions, lifecycle hooks, an explicit verification wrapper, and a custom host client are different integration surfaces. None should silently inherit the capabilities of another.

The portable behavior is the concise policy. Optional hooks improve observation where supported. Any future result reuse belongs behind an explicit, registered verification interface with truthful output. Do not replace an ordinary command with a fake success through a permission decision.

## 2. Documented tool-hook capabilities

The table summarizes current documentation, not installed-version compatibility. Recheck the sources and qualify an exact client build before implementation.

| Capability | Claude Code | Local Codex |
| --- | --- | --- |
| Before a supported tool | `PreToolUse` can affect the proposed invocation. | `PreToolUse` can deny or rewrite supported calls. |
| Completed result | `PostToolUse` handles successful execution; `PostToolUseFailure` covers execution failures. | `PostToolUse` also reports nonzero Bash exits. |
| Result replacement | `updatedToolOutput` can replace successful output after execution. | Post-hook feedback can replace the returned result after execution; this is not an execution skip. |
| Async callback | Cannot gate the already proceeding operation. | Cannot gate the already proceeding operation. |
| Coverage gaps | Prompt `@` insertion and `EndConversation` bypass relevant tool hooks. | Hosted tools and some specialized paths are outside local hooks; `write_stdin` does not repeat the original pre-hook. |

Sources: [Claude hooks reference](https://code.claude.com/docs/en/hooks), [Codex hooks](https://learn.chatgpt.com/docs/hooks).

Design consequence: EPTI does not alter tool inputs, grant permissions, or replace result payloads in its advisory increment. Even where replacement exists, post-processing cannot save execution time already spent and can conceal evidence if misused.

A successful shell transport response may contain a failed process outcome; adapters must parse the documented result rather than equating tool completion with test success. Keep pending unified-exec operations open until the final outcome is observed. Never count continuation polls as reruns.

## 3. Local execution and cloud orchestration are separate

OpenAI's plugin guidance explicitly excludes plugin hooks from cloud-orchestrated ChatGPT Work and limits synced Work to supported administrator-defined MCP hooks. Installing a web plugin does not deploy executable scripts to the execution machine. Do not advertise local Codex hook behavior as universal cloud behavior. [Plugins](https://learn.chatgpt.com/docs/plugins).

The packaging guide currently qualifies hook-containing plugins for manual Codex desktop installation and excludes them from the public plugin directory. It also documents local-marketplace configuration for supported clients. These are distribution qualifications; they do not prove a universal runtime restriction or universal support across desktop, CLI, IDE, and cloud. [Package your plugin](https://developers.openai.com/plugins/build/plugins).

For this design, distribution remains deferred. No marketplace compatibility, installation command, minimum supported version, or public release promise is made.

## 4. Platform-specific packaging must stay explicit

Claude documents its own plugin manifest and component paths. OpenAI documents a portable root manifest with OpenAI-specific settings and compatibility formats. The same conceptual component does not imply identical manifest lookup or hook merge behavior. [Claude plugin manifest](https://code.claude.com/docs/en/plugins-reference), [OpenAI packaging](https://developers.openai.com/plugins/build/plugins).

For a future package:

- Register each callback in one intended location and verify its actual registration count.
- Treat duplicate hook delivery as possible; event ingestion must be idempotent.
- Check managed policy and trust requirements rather than trying to work around them.
- Record the loaded configuration and tested host build in a compatibility receipt.
- Keep the full design package out of startup prompts. Package only the short policy and selected technical references.
- Do not interpret skill discovery or a filename reference as evidence that tracking has run since session start.

## 5. Explicit wrapper boundary

The future verification wrapper receives a registered check ID and a freshness/acceptance requirement. It returns structured evidence identifying actual execution, runner-native caching, historical reuse, or an unsatisfied check. The name and transport are implementation choices; no callable EPTI command exists in this package.

An MCP transport is possible where available. OpenAI documents STDIO and Streamable HTTP MCP servers. That provides a way to expose a tool, not automatic interception of every built-in tool. [MCP documentation](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

Design requirements:

1. The agent must deliberately call the wrapper or a documented host routing mechanism must route the request to it. No claim of universal interception is permitted.
2. Arbitrary commands bypassing the wrapper remain ordinary host operations. Their execution may be observed, but cannot be retroactively skipped.
3. The wrapper's reuse decision cannot approve another command or broaden its permitted arguments.
4. The wrapper must preserve the user's fresh-execution requirement through the underlying runner, including native-cache bypass when required and supported.
5. A missing wrapper or unavailable adapter leaves the instruction policy usable and runtime reuse disabled.

### Runtime state has an explicit owner

Stateful features require one qualified, task-lived owner process. It may be an existing in-process host integration or a deliberately started wrapper whose documented transport/lifecycle keeps it alive across requests. This is not a daemon installed implicitly by EPTI.

A standalone hook subprocess is not that owner: separate invocations do not share ordinary in-memory maps. Hooks may contribute events only when a qualified host route delivers them to the existing owner with attributable operation/task identity. Without that route, a hook can observe its own invocation but must not advertise accumulated history, task-wide deduplication, or a shared advice budget. Do not silently add disk persistence or IPC to repair the gap.

The capability receipt must identify the owner instance, its task lifetime, and which producers share it. The MVP uses one owner; it does not coordinate independent owners or multiple clients. Subagent events may share the task budget only when they reach that same qualified owner. Otherwise no cross-agent optimization is claimed, and independent observers must not each inject a separate task-wide advice allowance.

Context compaction within the owner's lifetime may preserve metadata while changing result availability. An owner restart loses the baseline. If the host cannot establish whether the task previously consumed its advice budget, disable further optional advice for that resumed task; ordinary authorized work continues. A new task budget requires an authoritative new task boundary, not an agent-renamed label.

## 6. Custom host-client option

A deployment that owns a Codex App Server client can use structured item lifecycle events. The documentation identifies `item/completed` as the final authoritative item state and documents context-compaction items. This can support clearer correlation than parsing transcript text. [Codex App Server](https://learn.chatgpt.com/docs/app-server).

This option requires owning that client integration. It is not a capability a generic plugin automatically acquires. Do not build a custom client solely to avoid a few repeated reads unless measured use justifies it. Transcript scraping is excluded from the initial design.

## 7. Capability receipt

Maintain a capability record per host build, surface, adapter build, tool route, and managed-policy context. Do not default untested features to supported.

```json
{
  "schema_version": 2,
  "platform": "codex",
  "surface": "local_cli",
  "host_version": null,
  "adapter_version": "design-only",
  "qualification_status": "untested",
  "tool_route": "registered-verification-wrapper",
  "state_owner_instance": null,
  "capabilities": {
    "retains_state_across_operations": "unknown",
    "identifies_task_boundary": "unknown",
    "observes_start": "unknown",
    "observes_terminal_result": "unknown",
    "correlates_continuations": "unknown",
    "observes_context_reset": "unknown",
    "provides_stable_source_revision": "unknown",
    "delivers_nonblocking_advice": "unknown",
    "qualified_verification_reuse": "unsupported"
  }
}
```

Use `supported`, `unsupported`, or `unknown` with a conformance-fixture reference for any supported claim. Documentation availability alone does not change `qualification_status` to tested.

Runtime coverage is per operation. A qualified adapter can still encounter an unsupported route, dropped event, disabled hook, revoked trust, or changed managed policy. Such an operation produces a coverage gap, not a silent success.

## 8. Stop callbacks and self-induced work

Claude's guide documents stop-hook continuation and a safeguard for repeated stop blocking. The existence of a platform safeguard does not justify adding an EPTI continuation loop. [Claude hook guide](https://code.claude.com/docs/en/hooks-guide).

EPTI's stricter design rule is zero efficiency-driven stop blocking. Any cleanup callback returns without asking for a final audit, an ACK, another test, or another model turn. Preserve unrelated host/project gates.

Similarly, do not attach a test suite to every file-edit event. The execution policy selects checks from the requested change. File changes invalidate relevant evidence; they do not automatically launch work.

## 9. Windows and source-view qualification

Claude documents PowerShell routing on Windows, including cases where a Bash-only matcher does not fire. Do not certify a Windows adapter from a Linux Bash test. [Claude hooks reference](https://code.claude.com/docs/en/hooks).

The future adapter must qualify path case handling, drive/UNC paths, symlinks or junctions, shell argument rules, encoding, container mounts, and editor buffers on each claimed environment. These are conformance requirements, not a mandate to implement every environment in the first release.

## 10. Required adapter fixtures

Demonstrate: a complete success, a real failure, denied execution, pending command plus terminal poll, cancellation, duplicate delivery, missing completion, async reordering, unsupported tool route, context reset, two agents, unavailable trust/configuration, normal shutdown, and absence of optional ACKs.

One adapter's success does not qualify another. After a host upgrade, rerun the bounded adapter contract fixtures before retaining a compatibility claim. Do not rerun application-wide tests just to test hook serialization.

## 11. Source maintenance

The links above were reviewed on 2026-11-20. They are evidence for the stated integration options and limits, not a permanent compatibility guarantee. Future implementers should record the exact host version and documentation revision used for qualification. Where a broad packaging description and a specific surface restriction differ, use the narrower surface restriction until tested or clarified.
