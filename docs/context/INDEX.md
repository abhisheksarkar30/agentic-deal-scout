# agentic-deal-scout — Context Docs

A dependency-free Node **Claude Code + OpenCode plugin** (`agentic-deal-scout`) that researches
shopping options for one requirement across **Amazon.in** and **Flipkart** using the user's own
already-logged-in browser session, compares them against the user's cart / wishlist /
saved-for-later, adds a price-history **buy-now / wait / no-signal** verdict and a
**brand-authenticity assessment**, and returns a deterministic ranked report. It is **read-only by
design**: it cannot buy, cannot change account state, cannot handle credentials, and a guard enforces
a per-site path allowlist on the one subagent allowed to touch the browser (Claude Code command hooks;
OpenCode native plugin hooks). India only for v1; adding a site is adding a JSON file, never a code
change. Four adapters ship: the Amazon.in and Flipkart shop adapters, the SpendMitra price-history
adapter (`kind: "history"`), and the 91mobiles off-site review adapter (`kind: "review"`). History
and off-site lookups are title-slug based and degrade to a gap/omitted key when a product is absent;
delivery pin-code checks are read-only and require the pin to be set in the browser. The *design*
source of truth is the converged plans under [docs/planning/](../../docs/planning/) — DS-1 for the
core, DS-2 for the browser registry, DS-3 for the authenticity check, DS-4 for the OpenCode port +
rename — which code comments cross-reference by section number.

## Stack inventory

| Unit | Language / Runtime | Framework | Role | Evidence |
|---|---|---|---|---|
| `agentic-deal-scout` plugin | Node.js (CommonJS), **zero dependencies** | Claude Code plugin | the whole product: manifests, Claude agents/skill, hook | [.claude-plugin/plugin.json](../../.claude-plugin/plugin.json), [package.json](../../package.json) |
| OpenCode plugin | Node.js (ESM), **zero dependencies** | OpenCode V2 server plugin | registers the OpenCode skill/agent and wires scoped `execute.before`/`execute.after` guard hooks around the same `scripts/guard.js` decisions | [opencode/package.json](../../opencode/package.json), [opencode/index.js](../../opencode/index.js) |
| Research subagent | Markdown + YAML frontmatter | Claude Code subagent / OpenCode subagent | browses with the 7 read-only browser tools its grant allows, returns JSON; Claude `tools:` or OpenCode `permissions`, no model pin | [agents/deal-scout.md](../../agents/deal-scout.md), [opencode/agents/deal-scout.md](../../opencode/agents/deal-scout.md) |
| Skill | Markdown | Claude Code skill / OpenCode skill | Claude `/agentic-deal-scout:find-best-deal`; OpenCode `find-best-deal`; orchestrates, never drives the browser; OpenCode spawns flat `deal-scout` foreground (`background: false`) | [skills/find-best-deal/SKILL.md](../../skills/find-best-deal/SKILL.md), [opencode/skills/find-best-deal/SKILL.md](../../opencode/skills/find-best-deal/SKILL.md) |
| Guard hook | Node | Claude Code `PreToolUse` + `PostToolUse` command hooks; OpenCode tool hooks | Claude matches every MCP tool call (`mcp__.*`); OpenCode scopes on session agent `deal-scout`; both deny tools/URLs by default (tool set read from `browsers/*.json`) and catch off-allowlist landings | [hooks/hooks.json](../../hooks/hooks.json), [scripts/guard.js](../../scripts/guard.js), [opencode/index.js](../../opencode/index.js), [browsers/](../../browsers) |
| Scripts | Node, `node:` builtins only | — | `policy` (pure decisions), `score` (validate+rank), `history` (price verdict), `trust` (brand authenticity), `report` (merge) | [scripts/](../../scripts) |
| Site adapters | JSON | — | per-site policy + URL templates; adding a site is a new file | [sites/](../../sites) |
| Browser registry | JSON | — | per-browser tool allowlist + Claude `prefixes` + required OpenCode `opencode_prefixes` + `url_bearing`/`landing_check`; **two ship** (`claude-in-chrome`, `chrome-devtools`), adding a browser is a new file | [browsers/](../../browsers) |
| Sale calendar | JSON | — | 8 approximate Indian sale windows | [data/sale-calendar.json](../../data/sale-calendar.json) |
| Tests | Node | `node:test` + `node:assert` | 202 tests, 9 files (including stubbed-context `test/opencode.test.js`), plus a 60-case in-product guard selftest | [test/](../../test), [package.json](../../package.json) |

## Modules

| File | When to open it | Why it's here |
|---|---|---|
| [architecture.md](architecture.md) | first — to understand how the pieces fit and where a change belongs | **core** |
| [build-and-run.md](build-and-run.md) | to run tests, the selftest, the report CLI, or to install/reload the plugin | **core** |
| [conventions.md](conventions.md) | before writing code — module shape, fail-closed rules, test style, commit format | **core** |
| [glossary.md](glossary.md) | when a term or identifier is unfamiliar (`covers`, `effective_price`, `R-number`, `bead`) | **core** |
| [security-and-permissions.md](security-and-permissions.md) | before touching the guard, policy, adapters, sanitizer, or the agent prompt | conditional — tool + path allowlists, Claude + OpenCode hook enforcement, `docs/SECURITY.md` R1–R13, PII sanitizer |
| [site-adapters.md](site-adapters.md) | to add a site, or to understand why a URL is blocked | conditional — the `sites/*.json` config-driven registry (`loadSites`); the catalog had no slot for it, so it is named plainly |
| [data-model.md](data-model.md) | to change any JSON shape passed between components | conditional — candidate / `history` / `trust` / report schemas; no DB, so the validators in code are the source of truth |
| [api-surface.md](api-surface.md) | to change a CLI script, either hook surface, or module exports | conditional — Claude hook stdin/exit-code protocol, OpenCode plugin JS surface, 3 CLI entry points (absorbs `cli-and-tooling`, which had no separate content) |
| [workflows.md](workflows.md) | to trace a run end to end, or to change either verdict ladder | conditional — seven multi-component flows; no retries and no transactions anywhere |
| [testing-and-quality.md](testing-and-quality.md) | to see what is covered, what is not, and the 23 mutation controls | conditional — `node:test`, 202 tests / 9 files, 60-case selftest matrix, no CI |

**Deliberately not generated** (no trigger signal in this repo): `mobile-app`, `frontend-web`,
`data-privacy-and-compliance` (nothing is persisted; no consent screen, health, kids or location
domain), `ml-data-pipeline`, `infra-and-deploy` (no Dockerfile/IaC/CI; installing the plugin is
documented in [build-and-run.md](build-and-run.md)), `integrations-and-external-services` (zero
dependencies; the external sites *are* the adapter system, covered by
[site-adapters.md](site-adapters.md)). **No `decisions/` ADRs**: the rejected alternatives are
already written down in the in-repo plan
([§9 "Alternatives considered and rejected"](../../docs/planning/DS-1-deal-scout-plugin.md)) and
duplicating them into ADR files would put the same fact in two places.

## Grounding rules for agents

1. **Discover, don't assume.** Every claim in this doc set is cited to a real file, and usually to a
   symbol or line. Treat a statement here as a hypothesis until you check the source — the code wins.
2. **Cite when you write.** When you add or change a claim, link the file (and symbol/line) that
   proves it. File links are relative to the file you are editing.
3. **Mark what you cannot verify.** Use `> ⚠️ ASSUMPTION:` or `> ❓ UNVERIFIED:` and say what
   evidence would settle it. Do not upgrade a prompt-level instruction into a mechanical control:
   this repo distinguishes them carefully, and [docs/SECURITY.md](../../docs/SECURITY.md) is explicit
   about which controls are unverified.
4. **One fact, one file.** Update the owning module rather than repeating it; `INDEX.md` links.
5. **Prefer identifiers over prose.** The codebase has its own vocabulary
   ([glossary.md](glossary.md)); use its exact spellings so later greps work.
6. **Watch the two overloaded names.** `R1`–`R10` in the DS-1 plan's §2 are *requirements*; `R1`–`R12`
   in SECURITY.md and `R1`–`R9` in the DS-1 plan's §6 are *residual risks*. Always say which.
7. **Do not read the docs as the design.** The converged plans under
   [docs/planning/](../../docs/planning/) (`status=converged`) are the design source of truth; code
   comments reference them by section (`§3.6`, `R4`).

## Last generated / refreshed

**2026-12-16** — mode: **refresh** (adapters + delivery + links): added `sites/spendmitra.json`
(`history`) and `sites/91mobiles.json` (`review`); candidate `delivery` field
(`{pin, available, note?}`) validated by `score.js`; skill/agent now take an optional `pin_code`,
report per-candidate delivery status against it, and always surface each candidate's product link;
exchange offers require a condition. Verified: `npm test` → **202/202** pass (9 files);
`node scripts/guard.js selftest` → **`selftest OK: 60 cases`**. Updated docs: `INDEX.md`,
`architecture.md`, `site-adapters.md`, `data-model.md`, `glossary.md`, `security-and-permissions.md`,
`workflows.md`, `build-and-run.md`, `testing-and-quality.md`.

Previous refresh: **2026-12-16** — mode: **refresh** (DS-4, `feat/ds-4-opencode-plugin`: native OpenCode V2 plugin
`opencode/` with skill/subagent registration and scoped guard hooks; `browsers/*.json` gained
required `opencode_prefixes`; `scripts/guard.js` exports `evaluatePre`/`evaluatePost`; repo/plugin
renamed to `agentic-deal-scout` with dual-harness descriptions). Scope: the 10 module docs plus
`INDEX.md` (11 files), diffed against the branch diff and the plan's §10 refresh list. `INDEX.md` and
9 module docs changed; `site-adapters.md` needed no changes. Count remains **10 module docs** (11
files including `INDEX.md`), **none added or retired**. Verified in the same pass: `npm test` →
**199/199** pass (9 files); `node scripts/guard.js selftest` → **`selftest OK: 60 cases`** (the
OpenCode policy cases live in unit tests, not the CLI selftest matrix).

Previous refresh: **2026-10-11** (DS-3 — `scripts/trust.js`, `trust` input/`trust_assessment` output,
`kind: "review"`). Before that: **2026-10-11** (DS-2 follow-up: second browser `chrome-devtools` and
grant switch). Before that: **2026-10-10** (DS-2 proper — `browsers/*.json` registry, `mcp__.*` hook
matchers, `landing_check` gate).
