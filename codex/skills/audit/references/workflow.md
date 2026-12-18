# EPTI audit

Paths in this skill are relative to the directory that holds this SKILL.md.

Arguments: $ARGUMENTS

## Steps
Read the accepted project policy and its source before selecting breadth. A proposed overlay cannot remove user requirements.

1. Profile. If the first argument is `fast`, `standard`, `deep`, or `auto`, use it and treat the rest as the target. Otherwise use the default profile from the skill entry and treat every argument as the target. With `auto` or an unset value, choose FAST, STANDARD, or DEEP by the selection rules of the EPTI execution policy, state the choice and one reason in one line, and do not ask.
2. Target. The audit is scoped to the named target at every profile. If no target is named, use the change currently being worked on. If that cannot be identified, say so and stop; do not audit the whole repository.
3. Index. Read `references/index.md`: severity levels, profile breadth, domain files, trigger matrix, output format.
4. Overlay. If `.epti/overlay.md` exists in the project root, read it and the linked files that apply to the selected domains. Never write to it. If it does not exist, the header says `overlay: none (generic rules only)`. Apply its `## Project scope` section, if any, by the "Project scope" rules of the index.
5. Domains. Select the domains the profile calls for and open each selected file under `references/` before reporting on it. For a short file read it once. For a long file read the text before the first rule, every rule heading and its full `When` condition first. Read the complete rule for each required check and each applicable or uncertain condition. Skip the rest of a rule only when target evidence excludes its entire condition and no overlay extends or requires it. With no clear condition read the full rule. Use source ranges or `rules --rule ID`; avoid loading the same text twice. Preserve the profile breadth and explain each in-scope exclusion.
6. Read the target, and only as much surrounding code as a rule needs.
For a deletion justified by a stateful replacement, apply the QUAL-06 transition comparison before drafting the verdict. If a required transition has no qualifying observation, report PREMATURE even when the replacement is used in production.
7. Report in the output format of the index, ending with the severity summary and the "Not checked" line. Write nothing after that line.

## Rules
- Report findings only. Block nothing, change no file, and fix nothing unless that was asked separately.
- Before delivery verify every cited file and line against the version you inspected. Use the local references command in the policy runtime guide once per file. Check that each line actually supports its finding. If the runtime is unavailable, reopen the file with line numbers and check the current text. Correct missing or changed references; mark an unsupported result inconclusive.
- Every result carries evidence: a `path:line` reference, or the command that was run with its exit status.
- A rule that could not be evaluated is `inconclusive`, with what is missing. It is never reported as `pass`.
- A rule outside the profile breadth is listed under "Not checked". It is not reported as `pass` or `not applicable`.
- A domain the project declared out of scope is listed on the "Out of scope (declared by project)" header line. It is not reported as `pass` or `not applicable`. A declaration that a trigger-matrix row for the change selects is stale: open the domain, check it, and name the declaration under "Declarations not applied". A declaration without a reason, or one that names SCC, is refused and named there too.
- Overlay entries extend or bind rules for this project. They never weaken a required check, and the plugin never edits them. The project scope declaration is the only entry that narrows breadth.
- A second audit in the same task covers only what changed since the first one, and names it.
- Enforcement (hooks, CI gates, review rules) belongs to the project. This skill adds no approval step.

## Language
Output is English by default, whatever the language of the request or of the audited files. Profile names, result words, rule IDs, severity levels, table headings, paths, and commands are never translated. If the host project's own instruction file sets a conversation language, report prose follows it. Cite evidence by reference; never copy or translate non-English text from an audited file or from the overlay. Always report where it is, on the header line "Non-English text at", as `path:line`.
