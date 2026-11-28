# EPTI Market Comparison and Proposed Niche

**Design revision:** 2.0-draft - **Sources reviewed:** 2026-11-20
**Status:** Primary-source research and design judgment. No competing plugin was installed or benchmarked in this review.

## 1. Positioning decision

Position EPTI as **a maintenance workflow for existing repositories that selects proportionate investigation and verification, preserves attributable evidence, and avoids repeating optional work when that evidence remains usable**.

Do not lead with "faster agents," "three modes," "fewer tokens," or "remembers completed work." The reviewed alternatives already address parts of these problems. EPTI needs a narrow, testable commitment: explain what evidence supports the current change, what became invalid, and why the next check is necessary or unnecessary.

This is a product hypothesis, not a claim of market-wide novelty. The strongest initial product may be a concise policy rather than a large plugin. Additional machinery must earn its cost on actual maintenance tasks.

## 2. Research scope and confidence

The comparison covers Karpathy Guidelines, Ponytail, Superpowers, GSD Core, Ralph Loop, and the specialist integrations named in the earlier discussion. Primary repository documentation, skill text, manifests, and maintainer benchmark reports support factual descriptions. Recommendations and competitive interpretations are this design's judgments.

Repository documentation can describe unreleased or surface-specific behavior. GSD Core links below use its current `next` branch. Advertised Claude/Codex support is not local compatibility testing. No popularity ranking, exhaustive feature audit, independent performance result, or verified absence across every implementation file is asserted.

## 3. Closest and adjacent approaches

| Approach | What the reviewed sources establish | Consequence for EPTI |
| --- | --- | --- |
| **Karpathy Guidelines** | The `nassimna` package is a third-party interpretation of Karpathy's observations. Its four principles address explicit assumptions, simplicity, limited changes, and goal-oriented verification. It supplies instructions/skills for Claude and Codex. [Rules](https://github.com/nassimna/karpathy-guidelines/blob/main/AGENTS.md), [repository](https://github.com/nassimna/karpathy-guidelines). | Adopt the underlying discipline in concise language. Do not claim official Karpathy authorship or treat instructions as an execution ledger. A second overlapping ruleset may add more context than value. |
| **Ponytail** | Current documentation includes `lite`, `full`, and `ultra` profiles; review, audit, debt, and benchmark commands; Claude/Codex integrations; and a Claude band/board with cost and execution indicators. It extends beyond source-code shortening. [README](https://github.com/DietrichGebert/ponytail/blob/main/README.md), [skill](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail/SKILL.md). | The closest behavioral competitor for small, economical solutions. Do not claim that it has no state, no hooks, or no test awareness. EPTI must distinguish an applicable execution receipt from a displayed status. |
| **Superpowers** | A broader development workflow. Its inline executor uses one implementing context, a persistent ledger, and one final fresh-context review; it avoids routine continuation prompts. Its brainstorming rules allow directly specified trivial work to proceed. [Inline execution](https://github.com/obra/superpowers/blob/main/skills/executing-plans/SKILL.md), [brainstorming](https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md). | A serious alternative, including for cost-conscious users. "No ACK," "fewer agents," and "persistent progress" are insufficient differentiation. Compare against its appropriate execution path, not only its heaviest configuration. |
| **GSD Core** | Provides an existing-repository workflow, inline `fast`, configurable `quick`, model/workflow budgets, and structured project state. Its verification guide describes report fingerprints that become stale when covered inputs change. [Commands](https://github.com/open-gsd/gsd-core/blob/next/docs/COMMANDS.md), [configuration](https://github.com/open-gsd/gsd-core/blob/next/docs/CONFIGURATION.md), [verification](https://github.com/open-gsd/gsd-core/blob/next/docs/how-to/verify-and-ship.md). | The closest architectural overlap. Fast paths, profiles, existing-code support, and stale-report detection already exist. EPTI's potential distinction is a smaller maintenance scope and a precise execution-evidence contract. |
| **Ralph Loop** | The official Claude plugin repeatedly supplies the task through a Stop hook. It offers cancellation, a completion phrase, and an optional iteration limit; the documented default limit is unlimited. [README](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/ralph-loop/README.md). | A persistence controller for a different need. Do not borrow completion blocking for routine maintenance. A textual completion signal is not independent verification. |
| **Code Change Verification** | The exact name exists as a repository-local skill in OpenAI's Agents Python repository. It prescribes final checks after review and a stable diff, permits focused iterative checks, and considers host contention. [Skill](https://github.com/openai/openai-agents-python/blob/main/.agents/skills/code-change-verification/SKILL.md). | A useful workflow precedent, not a verified general marketplace product. Its required full checks remain binding in that repository. The inspected skill does not establish a verification-signature cache. |

The two inspected behavioral packages do not establish a general, qualified test-result cache in their reviewed documentation. That limited finding does not prove that no comparable implementation exists elsewhere. GSD's report fingerprinting is meaningful overlap, but a report's freshness is not automatically the validity of an arbitrary test execution.

### Profiles address different questions

Ponytail's profiles primarily vary how strongly the agent pushes toward a smaller solution and questions scope. EPTI's proposed FAST, STANDARD, and DEEP profiles vary investigation and assurance for the accepted task. They should not be advertised as direct equivalents. GSD's fast/quick commands and Superpowers' execution choices also show that configurable process weight is already established territory. See [execution-profiles.md](execution-profiles.md) for EPTI's actual contract.

## 4. Specialist tools: integrate selectively

These tools usually supply capabilities or evidence. They do not all compete for ownership of the development workflow.

| Tool | Documented role | Proposed EPTI treatment |
| --- | --- | --- |
| [Context7](https://github.com/upstash/context7) | Documentation through MCP, CLI/skills, and plugin packaging, including version-specific library material. | Use when API knowledge is missing or needs verification. Bind retained findings to the library/version; documentation is not a passing project test. |
| [Playwright MCP](https://github.com/microsoft/playwright-mcp/blob/main/README.md) | Browser automation and accessibility observations. Its README also discusses CLI/skills tradeoffs for coding agents. | Use for relevant UI evidence. Browser session, deployed build, and backend state can change independently of local files. No default caching of browser actions or live UI conclusions. |
| [Anthropic code-review](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/code-review/README.md) | Pull-request review using parallel agents and confidence filtering. | Associate findings with the reviewed change. Do not add another broad review automatically. A review judgment is a different evidence type from a test execution. |
| [Anthropic code-simplifier](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/code-simplifier/agents/code-simplifier.md) | Specialized simplification of recently changed code while intending to preserve behavior. | Invoke only within the accepted task. Its edits invalidate affected evidence; simplification must not restart an endless edit-verify cycle. |
| [Anthropic frontend-design](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/frontend-design/README.md) | Frontend implementation with explicit visual direction. | Use for requested design work. Ordinary maintenance should not acquire an unsolicited redesign stage. |
| [GitHub MCP server](https://github.com/github/github-mcp-server) | Repository, issue, pull-request, and workflow integration. | Preserve commit and workflow-run identity. PR review, CI execution, and a human approval are separate observations. Resolve which GitHub integration is actually installed. |
| [OpenAI skills catalog](https://github.com/openai/skills) | A collection, not a single workflow. Its current README marks that repository deprecated and directs examples to `openai/plugins`. | Compare individual skills. Do not base a new distribution design on an obsolete catalog layout. |
| [Skill Creator](https://github.com/openai/skills/blob/main/skills/.system/skill-creator/SKILL.md) | Authoring and updating skills. | Useful during later EPTI authoring; no default role in executing each maintenance task. |
| [OpenAI Docs / Developers bundle](https://github.com/openai/openai-developers-for-claude/blob/main/README.md) | OpenAI documentation skills and the public Docs MCP integration. | Invoke for relevant OpenAI questions, not as an unconditional maintenance step. |

## 5. Performance evidence and its limits

Ponytail's maintainer reports a historical **22% token reduction** in a [2026-06-18 benchmark](https://github.com/DietrichGebert/ponytail/blob/974d940a1c5344210874150b98ff0d2c861fab6a/benchmarks/results/2026-06-18-agentic.md): twelve feature tasks, four runs per arm, one model. The report records limitations and harness corrections. It is neither independent evidence nor a guarantee for other workloads.

The newer [2026-10-07 report](https://github.com/DietrichGebert/ponytail/blob/main/benchmarks/results/2026-10-07-agentic.md) reports **45% fewer output tokens**, 26% lower cost, and 41% less time across 39 tasks with five runs per arm in Claude Code. Bash was disabled in every arm; checks ran afterwards in the harness. Only eighteen tasks had executable hidden correctness checks. This evaluates code production under those conditions, not repeated shell verification or debugging loops.

Do not compare the historical "tokens" figure directly with "output tokens," generalize these measurements to Codex, or add them to hypothetical EPTI savings. Stacked plugins require their own measurement. No quantitative performance claim for EPTI is currently justified.

## 6. A deliberately narrow initial audience

The initial user maintains an existing application with established conventions and test commands. Their repeated work consists of localized fixes, modest feature changes, reopened investigations, and completion after context loss. They need the agent to finish the authorized task with enough evidence and little procedural overhead.

The initial job is:

> Given this maintenance request, make the required change, retain useful evidence, explain the necessary checks, and stop when the agreed result is supported.

EPTI should initially exclude project-roadmap generation, general autonomous overnight development, organization-wide compliance, universal vulnerability audits, and a new build cache. These exclusions make the product easier to evaluate; they do not prevent DEEP investigation of a consequential maintenance change.

### Three representative moments of value

| Situation | Useful EPTI behavior | Unacceptable shortcut |
| --- | --- | --- |
| A small fix is ready, then the context is compacted. | Recover the affected scope, unresolved obligations, and available evidence references. Reread cheaply if the result is no longer accessible. | "This file was already read" becomes a prohibition on rereading. |
| A formatter, behavior test, and review all produced results. | Keep their purposes distinct; show which current acceptance obligation each can support. | A green formatter or favorable review is promoted into proof of behavior. |
| An unrelated local edit follows a qualified check. | Assess the check's actual input contract; preserve unaffected evidence only when that contract supports it. | Skip from a broad Git hash or rerun everything merely because any file changed. |

These are proposed outcomes, not promises that an initial hook can observe all relevant state. A missing capability means ordinary work proceeds without that optimization.

## 7. What would make the niche defensible?

The feature names alone are easy to copy. A more credible advantage would come from well-qualified adapters, carefully scoped check contracts, useful failure fixtures, and measured low overhead on maintenance work. Those assets do not exist merely because this design describes them.

EPTI should make five commitments:

1. **Explain each verification decision.** A compact reason identifies the obligation, current inputs, receipt, freshness requirement, or missing condition. Explanations are available on demand; they do not require a verbose message for every operation.
2. **Separate evidence properties.** Validity, accessibility, coverage, execution origin, and current acceptance are independent. A completed operation is not automatically useful evidence for the next request.
3. **Preserve the actual runner.** Native caches already handle their supported dependency and output contracts. EPTI coordinates evidence and avoids duplicate orchestration; it does not replicate a general build system.
4. **Keep one workflow owner.** When a framework already controls planning, reviews, and continuation, EPTI provides bounded assistance without launching a second lifecycle.
5. **Publish complete-task measurements.** Account for misses, context injection, process startup, human interruptions, failures, and rework. A high cache-hit count is not a product result.

The three mechanisms support these commitments without becoming three autonomous agents. The tracker retains observations and obligation references; the cache evaluates qualified receipts; the loop detector provides bounded repetition advice. The shared resolver chooses at most one useful message.

## 8. Compatibility decisions

| Conflict | Required design response |
| --- | --- |
| Superpowers requires fresh completion verification. | Its [verification policy](https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md) remains authoritative when selected. Keep old evidence as history; do not substitute it for the required execution. |
| A workflow requires a test to fail before implementation. | Preserve its [TDD phase](https://github.com/obra/superpowers/blob/main/skills/test-driven-development/SKILL.md). An intentional failing run is not a futile loop. |
| GSD provides a verification report. | Preserve its provenance and covered inputs. A report, human UAT response, and deterministic runner receipt remain different evidence types. |
| Ralph owns continuation. | EPTI does not counteract its Stop controller or answer it recursively. Remain observational unless the user changes the selected workflow. |
| Several plugins inject similar simplicity rules. | Consolidate deliberately in the authorized configuration. EPTI does not rewrite or disable other plugins merely to reduce prompt size. |
| Another plugin edits code after a check. | Reassess affected evidence using the actual input boundary. Do not trust an old "tests passed" indicator by itself. |

EPTI should complement selected specialist tools, not recommend installing the entire table. More plugins are not an efficiency strategy.

## 9. Evaluation and commercial decision

First compare the existing agent/workflow with a short EPTI policy. Then evaluate the incremental tracker/advice cost. Only afterwards assess one qualified reuse family. Include suitable alternatives: Superpowers inline execution, GSD fast/quick as appropriate, and Ponytail under the same client and acceptance conditions.

Use representative maintenance tasks with real command execution, context resets, stale evidence, and legitimate retries. Include cheap tasks where EPTI is likely to lose. Separate Claude and Codex results. Preserve competitors' required gates and disclose differences; do not silently weaken a competitor or cherry-pick its most expensive configuration.

Proceed with runtime development only if the added mechanism improves complete-task cost or predictability without losing correctness or required checks. If the short policy produces the benefit, ship the short policy. If existing runner caching and a competitor already solve the target workload, narrow EPTI further or stop that feature.

**Recommendation:** proceed with this focused design and a later controlled maintenance evaluation. Do not claim general superiority, unique market coverage, or percentage savings before that evidence exists.
