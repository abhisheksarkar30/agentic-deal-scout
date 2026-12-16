<!-- version=5, status=converged -->
# DS-4 — ship a native OpenCode plugin alongside Claude Code, and rename the repo to agentic-deal-scout

Issue: none (request came from the user in chat: "implement an opencode version of this
skill/plugin. all previous implementation must be complete and stable"; followed by "validate the
above scope w.r.t the other plugin/skills we migrated as part of the agentic-ai-artifacts,
agentic-cross-review-impl etc repos in this system as sibling repo to the current. also, rename the
current repo, desc accoridngly"; confirmed "if the other repos have better proven strategy, go with
it. agentic-deal-scout is fine".)
Branch: `feat/ds-4-opencode-plugin` (off `origin/main` at `905ac22` — DS-1..DS-3 merged)
Beads: `.beads/DS-4/` (filled in at Phase 3)

## 1. Problem

The plugin is Claude Code-only. A user on OpenCode must install the Claude Code-compat bridge
(`agentic-ai-artifacts/opencode/claude-code-compat.ts`) and hope its hook translation carries this
plugin's security model. It does not: the bridge calls `claudeToolName(event.tool)` and
`matcherMatches(h.matcher, tool)` against `mcp__.*` matchers
([`claude-code-compat.ts:1014-1042`](../../../agentic-ai-artifacts/opencode/claude-code-compat.ts)) while
OpenCode names MCP tools `<server>_<tool>` (e.g. `chrome-devtools_list_pages`), so neither the
Claude hook matcher nor `checkTool`'s `mcp__…__` prefix strip matches the real OpenCode tool name.
The bridge is also not the proven strategy for a plugin that owns its own hooks: the sibling
`agentic-keepawake` repo ships a native `opencode/` package (`opencode/index.js`, plain `{ id, setup }`
export, no `@opencode/plugin` dependency, stubbed-context selftest) and a root README section.
`agentic-ai-artifacts` and `agentic-cross-review-impl-loop` ship OpenCode-native static copies under
`opencode/skills` and `opencode/agents` (V2 frontmatter, `mode: subagent`, explicit deny-all
permissions, flat IDs) in addition to their Claude copies.

Separately, the repo and plugin are named `claude-deal-scout`, which is now wrong for a plugin that
runs on more than Claude Code. The family convention for harness-agnostic tooling is `agentic-*`
(`agentic-keepawake`, `agentic-ai-artifacts`, `agentic-cross-review-impl-loop`); the user chose
`agentic-deal-scout`.

The core — `policy.js`, `guard.js`, `score.js`, `history.js`, `trust.js`, `report.js`, `sites/*.json`,
`browsers/*.json`, `data/sale-calendar.json` — is Node builtins only and already harness-neutral; it
must stay one implementation.

## 2. Requirements and verified root causes

| # | Requirement | Root cause / current state (verified in code) | Decision |
|---|---|---|---|
| R1 | Install and run deal-scout natively on OpenCode V2, without a Claude-compat bridge. | No OpenCode package or files exist in this repo. Claude Code loads `.claude-plugin/plugin.json` (`name: "claude-deal-scout"`, `version: "0.1.14"`), `hooks/hooks.json` (`PreToolUse`/`PostToolUse`, `mcp__.*`), and `${CLAUDE_PLUGIN_ROOT}` shell paths in `skills/find-best-deal/SKILL.md:17,60,76`. Sibling proven shape: `agentic-keepawake/opencode/{package.json,index.js,selftest.mjs}`. | Add `opencode/` ESM package with `package.json` (`exports: "." -> "./index.js"`, `type: module`, `private`, zero deps) and default `{ id, async setup(ctx) }`, loaded via `{ "package": "<repo>/opencode" }`. |
| R2 | OpenCode-native skill and `deal-scout` subagent, model-independent, with the same read-only scope. | Claude skill spawns `claude-deal-scout:deal-scout` foreground (`SKILL.md:63-64`, renamed in R5) and uses `${CLAUDE_PLUGIN_ROOT}`; Claude agent grant is frontmatter `tools: mcp__chrome-devtools__…` (`agents/deal-scout.md:4`). OpenCode agents use flat IDs, `mode: subagent`, `permissions` (deny `*` then allow exact actions), and MCP tool action names `<server>_<tool>`. OpenCode's `subagent` tool takes a `background` boolean; sibling OpenCode commands/agents spawn a subagent foreground with `background: false` whenever the next step depends on its returned report (`agentic-ai-artifacts/opencode/commands/develop-story.md:153`, `agentic-cross-review-impl-loop/opencode/agents/plan-conductor.md:118-119`). | Add `opencode/skills/find-best-deal/SKILL.md` and `opencode/agents/deal-scout.md` (V2 frontmatter, no `model:` key). Plugin reads and registers both dynamically (`ctx.skill.transform` / `ctx.agent.transform`), substituting the repo root for `${DEAL_SCOUT_ROOT}` in the skill and registering the agent's `permissions` from `opencode/agents/deal-scout.md` verbatim. The OpenCode skill spawns the flat `deal-scout` subagent foreground and waits for its returned report before scoring (§3.4). That static `permissions` block is the single OpenCode grant selector; its exact ordered full-list test contract is defined once in §3.1. |
| R3 | Preserve the mechanical guard on OpenCode: default-deny browser tool allowlist, URL/path allowlist, post-landing scan, scoped to `deal-scout`. | `scripts/guard.js:32` scopes to `claude-deal-scout:deal-scout` and exits 2 on any error (`:181-184`); `evaluatePre` (`:91-112`) reads `tool_name` + `tool_input.url`; `evaluatePost` (`:134-165`) scans `tool_response` for URLs; `scripts/policy.js:73-90` `checkTool` strips only `prefixes` (`mcp__…__`) and `:126-156` `checkUrl` is the URL control. `guard.js` runs `main()` unconditionally on import (`:372`), so the plugin cannot reuse it in-process yet. | Extend browser adapters with `opencode_prefixes` (and `checkTool` strips them too). Export `evaluatePre` / `evaluatePost` (plus `AGENT_TYPE` for the skill-spawn pin) from `guard.js` and run `main()` only under `require.main === module`. In `opencode/index.js`, register `ctx.tool.hook("execute.before")` and `execute.after`: resolve the session agent with `ctx.session.get({sessionID})`; enforce only when agent === `"deal-scout"`; resolve the registry env paths and call `loadSites`/`loadBrowsers` inside each hook callback **after** the scope return, so a broken registry fails closed only for `deal-scout` calls; throw on block (before and after) so OpenCode returns an error instead of the off-allowlist page. Any failure inside the scoped path propagates as a block. |
| R4 | Tests prove the OpenCode wiring, policy extension, grant and rename. | Existing suite is 176 tests over `test/*.test.js` (`npm test`). No OpenCode test; no test for OpenCode prefixes; `test/browser.test.js:63-88` checks the Claude agent grant only; `test/guard.test.js:11` hardcodes the old agent type. | Add `test/opencode.test.js` with stubbed OpenCode context (skills/agents/tool hooks/session lookup), extend `test/browser.test.js` + `test/policy.test.js` for `opencode_prefixes` and `<server>_<tool>` names, update `test/guard.test.js` for the renamed default scope. |
| R5 | Rename repo/plugin to `agentic-deal-scout` and descriptions to cover both harnesses. | Current name in every live location listed in §3.5's rename inventory (including `skills/find-best-deal/SKILL.md:63`, `hooks/hooks.json:2`, `README.md:242,246`, `scripts/policy.js:4`, `docs/SECURITY.md:96,213`, and the live context-doc lines in §3.5 / §10's grep checklist); old name is Claude-specific, and the skill's spawn target is functional. | Rename GitHub repo (non-interactive, verified) and local checkout safely from outside the repo cwd, update remote; rename plugin/marketplace/package names and descriptions to "Claude Code and OpenCode"; update guard default agent type to `agentic-deal-scout:deal-scout` and the Claude skill spawn target to match; update live docs; leave historical plans/beads and old `.beads` records untouched. |
| R6 | Document OpenCode install/use and refresh the context docs. | README has Claude Code install only (`:14-32`); `docs/context/*` describe only Claude Code and `claude-deal-scout`. Stale claim already found: `docs/context/build-and-run.md:35-39` says hooks run from the cache, while `README.md:244-248` records directory-marketplace hooks run from checkout. | Add README "OpenCode" section + install/usage/limits, brief `opencode/README.md`, update `docs/SECURITY.md` for the OpenCode hook surface/residual, refresh `docs/context` in Phase 5.6. |

**Decisions taken with the user (Phase 1):** implement a native OpenCode version, not only a
compat-bridge check; follow the proven sibling strategy (`agentic-keepawake`'s native `opencode/`
package + `agentic-ai-artifacts`'s OpenCode-native skill/agent copies); rename the repo/plugin to
`agentic-deal-scout` and descriptions accordingly.

**Verified sibling evidence:**
- [`agentic-keepawake/opencode/package.json`](../../../agentic-keepawake/opencode/package.json):
  `opencode-agentic-keepawake`, `type: module`, `private: true`, `exports ".": "./index.js"`, test
  script.
- [`agentic-keepawake/opencode/index.js`](../../../agentic-keepawake/opencode/index.js): default object
  with `id` and V2 `setup(ctx)`; maps `ctx.tool.hook("execute.before"/"execute.after")`,
  `ctx.session.hook(...)`, `ctx.event.subscribe(...)`; no `@opencode/plugin` import, zero deps.
- [`agentic-keepawake/opencode/selftest.mjs`](../../../agentic-keepawake/opencode/selftest.mjs): drives
  the plugin with a stubbed context and asserts hook registration/behavior.
- [`agentic-ai-artifacts/opencode/README.md`](../../../agentic-ai-artifacts/opencode/README.md) and
  [`agentic-cross-review-impl-loop/opencode/agents/plan-conductor.md`](../../../agentic-cross-review-impl-loop/opencode/agents/plan-conductor.md):
  opencode-native static copies use `description`, `mode: subagent`, `permissions` with deny-all
  first, flat agent IDs, no Claude `tools:` field.

## 3. Design

### 3.1 R1 — native OpenCode package (`opencode/`)

New files:
- `opencode/package.json`:
  ```json
  {
    "name": "opencode-agentic-deal-scout",
    "version": "0.2.0",
    "type": "module",
    "private": true,
    "license": "MIT",
    "description": "OpenCode plugin for agentic-deal-scout: read-only shopping research across Amazon.in and Flipkart.",
    "exports": { ".": "./index.js" }
  }
  ```
  No dependency on `@opencode/plugin` (sibling `agentic-keepawake` proves the plain default-object
  form works in V2; it also keeps the repo zero-deps).
- `opencode/index.js`: ESM; resolves `REPO_ROOT = path.resolve(dirname(fileURLToPath(import.meta.url)), "..")`;
  uses `createRequire(import.meta.url)` to load the CommonJS scripts. Default export:
  ```js
  export default { id: "deal-scout", async setup(ctx) { ... } }
  ```
  Setup:
  1. Load `opencode/skills/find-best-deal/SKILL.md` and `opencode/agents/deal-scout.md`; parse their
     frontmatter (`name`, `description`, `mode`, and the `permissions` list for the agent;
     `name`, `description` for the skill). Setup does **not** load `sites/` or `browsers/`.
  2. `ctx.skill.transform(editor => ...)`: add/update skill id `find-best-deal` with content =
     skill body with `${DEAL_SCOUT_ROOT}` replaced by `REPO_ROOT.replace(/\\/g, "/")`, `path` =
     absolute SKILL.md path, `autoinvoke: true`. Use `editor.update` when `editor.get(id)` exists,
     else `editor.add` (same pattern as `agentic-keepawake` / `claude-code-compat.ts:306-323`).
  3. `ctx.agent.transform(editor => ...)`: `editor.update("deal-scout", agent => ...)` creates the
     subagent if absent (`agentic-keepawake`/bridge pattern). Set `id: "deal-scout"`, `name`,
     `description`, `mode: "subagent"`, `hidden: false`, `system: body`. Set `permissions` to the
     parsed frontmatter list from `opencode/agents/deal-scout.md` verbatim (below). **Do not set
     `model`** — preserves the repo's model independence (`README.md:158-163`).
  4. Register tool hooks first (R3, §3.3); the registry paths and `loadSites`/`loadBrowsers` are
     resolved inside each hook callback, never at setup. Return cleanup disposing hook
     registrations if returned.
- `opencode/selftest.mjs` is not required separately: tests live in `test/opencode.test.js` (repo
  convention, `npm test`); the stub context is the same driver shape as the sibling selftest.

**OpenCode grant selector.** The grant lives in one place: the `permissions` flow-mapping list in
`opencode/agents/deal-scout.md` (single source of truth for both static-fallback and dynamic
registration; `chrome-devtools` by default, mirroring `agents/deal-scout.md:4`):
```yaml
- { action: "*", resource: "*", effect: deny }
# then one allow entry per opencode_prefix × allow tool:
- { action: "chrome-devtools_list_pages", resource: "*", effect: allow }
```
Per OpenCode permissions docs, MCP action names are `<server>_<tool>` and hyphens survive, so
`chrome-devtools_list_pages` is the action. Denying `*` also denies `execute`, which per OpenCode
permissions docs removes Code Mode and lists MCP tools directly while nested tools still enforce
their rules (live behavior is in §5.3). `opencode/index.js` parses and registers this list verbatim
— it does not build or overwrite permissions from `browsers/*.json` at setup — so a broken registry
cannot break agent registration and dynamic registration cannot drift from the static file.
`test/opencode.test.js` + `test/browser.test.js` assert an exact ordered full-list equality — first
rule `{ action: "*", resource: "*", effect: deny }`, then the exact `opencode_prefixes` × `allow`
allow entries for exactly one shipped adapter (not merely the allow subset) — and that the plugin
registers that full parsed list verbatim; drift on any rule or on order fails loudly (mirrors
`test/browser.test.js:63-88`). Swapping the OpenCode browser is editing this one block (plus the
Claude `tools:` block if Claude is also swapped); README documents it in §3.6. Static-fallback
installs have **no guard hooks** — only this agent permission list — and `opencode/README.md` +
README say so (§3.6).

### 3.2 R3 (registry half) — OpenCode MCP names in `browsers/*.json`

Modify `browsers/chrome-devtools.json` and `browsers/claude-in-chrome.json` to add:
- `chrome-devtools.json`: `"opencode_prefixes": ["chrome-devtools_"]`
- `claude-in-chrome.json`: `"opencode_prefixes": ["claude-in-chrome_", "Claude_Browser_"]`

(The values are the existing server prefixes without the Claude `mcp__`/trailing `__` wrapper;
OpenCode names tools `<server>_<tool>` per its MCP docs.)

`scripts/policy.js`:
- Add `isOpenCodePrefix(v)`: non-empty string, length > 1, ends in `_`, and contains no `__`
  (rejects `_`, a missing trailing `_`, and Claude-shaped values like `mcp__x__`). Require
  `opencode_prefixes` in `validateBrowsers` as an `isUniqueStringList` (`:324-326`), and enforce
  cross-file uniqueness over the **union** of `prefixes` and `opencode_prefixes` in one shared map
  (a collision within an adapter or across adapters fails naming both files, same invariant as
  `seenPrefixes` at `:367-372`). Keep the existing per-adapter and cross-adapter invariants.
- `validateBrowsers` must copy the new field into the returned adapter objects:
  `opencode_prefixes: opencode_prefixes.slice()` beside `prefixes` (`:381-389`).
- `checkTool(tool, browsers)` (`:73-90`): strip any prefix from `b.prefixes` **or**
  `b.opencode_prefixes`; keep the `includes('__')` unknown-prefix denial and the allow-set check.
  Bare names remain accepted so existing Claude/selftest callers and unit tests are unchanged.
- `browserEntry` synthetic fixtures in `test/browser.test.js` gain `opencode_prefixes`; shipped
  adapter tests assert both prefix lists are derived from the same server names and that
  `checkTool("chrome-devtools_list_pages")` resolves to bare `list_pages` while
  `checkTool("chrome-devtools_click")` is denied. Validation tests cover each malformed shape
  (`""`, `"_"`, `"x"` no trailing `_`, `"mcp__x__"`, `"a__b_"`, duplicates within the list) and a
  Claude-prefix/OpenCode-prefix collision across adapters.

### 3.3 R3 (hook half) — shared guard decisions in `opencode/index.js`

`scripts/guard.js` refactor (minimal, preserves CLI behavior):
- Change `const AGENT_TYPE = process.env.DEAL_SCOUT_AGENT_TYPE || 'agentic-deal-scout:deal-scout'`
  (R5 rename; `test/guard.test.js:11` updated).
- Rename stderr prefix `claude-deal-scout guard:` → `deal-scout guard:` at `:65` and `:182`
  (update any exact assertions/docs in the same bead).
- Guard `main()` with `if (require.main === module) main();` and export
  `{ evaluatePre, evaluatePost, collectUrls, AGENT_TYPE }` (plus other constants only if tests need
  them). `evaluatePre`/`evaluatePost` keep their current signatures and return shapes (`{code,
  stdout, stderr}` / `{code:0, stdout: JSON decision}`), so the 60-case CLI selftest and existing
  spawned tests stay the contract.
- `opencode/index.js` reads the directory env seams **inside each hook callback** (never at module
  load or setup): `process.env.DEAL_SCOUT_SITES_DIR || path.join(ROOT, "sites")`, same for
  `DEAL_SCOUT_BROWSERS_DIR` (`guard.js:56-60`), then calls `loadSites`/`loadBrowsers` there. Hook
  registration in `setup(ctx)` reads no registry, so a broken registry cannot prevent hook
  registration and a test can set the env after setup.
- Scope helper:
  ```js
  async function sessionAgent(ctx, event) {
    const sessionID = event?.sessionID || event?.session?.id;
    if (!sessionID || typeof ctx.session?.get !== "function") return undefined;
    try { return (await ctx.session.get({ sessionID }))?.agent; } catch { return undefined; }
  }
  ```
  Only `agent === "deal-scout"` is enforced; other agents' calls are untouched, and registry
  loading happens **after** the scope check inside each callback (matching `guard.js:350-354`), so
  a broken registry fails closed only for `deal-scout` calls. A session lookup failure is treated
  as unknown/not-deal-scout; residual documented in `docs/SECURITY.md` as R13 (§3.6).
- `execute.before`: if `await sessionAgent(ctx, event) !== "deal-scout"` return; then build
  `{ tool_name: event.tool, tool_input: event.input ?? {} }` and call
  `evaluatePre(payload, loadSites(SITES_DIR), loadBrowsers(BROWSERS_DIR))` with `SITES_DIR` /
  `BROWSERS_DIR` resolved from `process.env` on that call. If `outcome.code === 2`,
  `throw new Error(reason)` (strip the `deal-scout guard:` prefix from stderr or use it verbatim).
  Any thrown error inside the scoped path propagates (fail closed); do not catch and allow.
- `execute.after`: same scope gate first; then build
  `{ tool_name: event.tool, tool_response: event.result ?? event.error }`, call
  `evaluatePost(...)` with registries resolved per call. If `outcome.stdout` parses to
  `{ decision: "block", reason }`, throw `new Error(reason)` so the tool result is discarded (the
  OpenCode equivalent of the Claude PostToolUse block). Non-landing tools are returned untouched
  by `evaluatePost`'s existing `landing_check` gate (`guard.js:143-144`), so page-text tools are
  never scanned.
- `opencode/index.js` must not import `scripts/guard.js` without the `require.main` guard (it would
  exit the server); the guard refactor is therefore a dependency of the plugin bead.

### 3.4 R2 — OpenCode-native skill and subagent files

`opencode/skills/find-best-deal/SKILL.md`:
- Frontmatter `name: find-best-deal`, `description:` same user-facing intent as
  `skills/find-best-deal/SKILL.md:2-4`, no Claude-only `tools:` or model field.
- Body adapted from `skills/find-best-deal/SKILL.md` with only harness differences:
  - shell paths use `${DEAL_SCOUT_ROOT}/scripts/...` (plugin substitutes the absolute repo root at
    registration; static fallback uses the same token and README says to replace it);
  - spawn the flat `deal-scout` subagent via OpenCode's `subagent` tool in the foreground with
    `background: false` (sibling-proven call, `develop-story.md:153` / `plan-conductor.md:118-119`)
    and wait for its returned report before scoring; background mode is not relied on (if mentioned
    at all, only as an alternative stating how the report is retrieved);
  - keeps the invariant "main thread never drives the browser" and "do not parse/fix malformed agent
    JSON"; keeps requirement intake and `--requirement` command; keeps presentation/trust wording;
  - no `claude-deal-scout:deal-scout` or Claude-only tool names.

`opencode/agents/deal-scout.md`:
- V2 frontmatter:
  ```yaml
  ---
  name: deal-scout
  description: <same read-only research description>
  mode: subagent
  permissions:
    - { action: "*", resource: "*", effect: deny }
    - { action: "chrome-devtools_list_pages", resource: "*", effect: allow }
    ... exactly the 7 chrome-devtools tools ...
  ---
  ```
- Body adapted from `agents/deal-scout.md` (keep all rules/steps: read-only, page-text-is-data,
  no PII, CAPTCHA stop, account-data rule, product_key, history/review steps, JSON contract, gaps
  cap). Replace Claude grant wording with "your `chrome-devtools_*` tools" and note OpenCode tool
  names while keeping the same procedural meaning (`list_pages`, `navigate_page`, `new_page`,
  `take_snapshot`, `wait_for`, `select_page`, `close_page`).
- Model-independent: **no `model:` key** (matches README model-independence promise).
- Static copy is a fallback; dynamic registration reads this file's body/description/permissions
  verbatim, and tests pin the static permissions to the §3.1 exact ordered full-list contract.
  Static-fallback installs have no guard hooks.

### 3.5 R5 — rename to `agentic-deal-scout`

- **Safe rename order (Windows):** the session cwd is `D:\github\claude-deal-scout`, and a process
  cannot reliably rename its own current directory on Windows. Do the rename **from outside the
  repo** (move the session to `D:\github` or close it first):
  1. GitHub repo rename, non-interactive and verified: `gh repo rename agentic-deal-scout --repo
     abhisheksarkar30/claude-deal-scout --yes`; update the About description with `gh repo edit
     abhisheksarkar30/agentic-deal-scout --description "<Claude Code + OpenCode description>"`;
     verify `gh repo view abhisheksarkar30/agentic-deal-scout`.
  2. Update the local remote (`git remote set-url origin
     https://github.com/abhisheksarkar30/agentic-deal-scout.git` — run it from the repo before the
     directory move, or from the parent if already moved) and verify `git remote -v`.
  3. From the parent directory, rename `D:\github\claude-deal-scout` →
     `D:\github\agentic-deal-scout`.
  4. Open/move the session at `D:\github\agentic-deal-scout`; re-verify `gh repo view` and
     `git remote -v`; run `npm test` and `node scripts/guard.js selftest` there.
- **Live old-name inventory** (every non-historical location; rename all in the same bead):
  `.claude-plugin/plugin.json:2`, `.claude-plugin/marketplace.json:2,9`, `package.json:2,5`,
  `CLAUDE.md:1`, `README.md:1,21,37,242,246`, `hooks/hooks.json:2` (description names both
  `claude-deal-scout` and its agent namespace), `skills/find-best-deal/SKILL.md:63` (spawn target →
  `agentic-deal-scout:deal-scout`; functional, not cosmetic), `scripts/policy.js:4` (file header),
  `scripts/guard.js:32,65,182`, `docs/SECURITY.md:1,96,213`, `test/guard.test.js:11`, plus the live
  context-doc lines (also covered by §10's `claude-deal-scout` grep rule):
  `docs/context/build-and-run.md:8,19,28,36,64,69,71,84`,
  `INDEX.md:1,21,23`, `api-surface.md:25,70,123`, `architecture.md:43,72`, `glossary.md:67`,
  `workflows.md:11,61`, `conventions.md:90`. Historical `docs/planning/DS-1..DS-3` and
  `.beads/DS-1..DS-3` are excluded.
- Manifests: `.claude-plugin/plugin.json` `name: "agentic-deal-scout"`, version bump (0.1.14 →
  0.2.0), description "Read-only shopping research for Claude Code and OpenCode: …";
  `.claude-plugin/marketplace.json` name + plugin entry name/description; `package.json` name
  `agentic-deal-scout`, version 0.2.0, description.
- Guard default `AGENT_TYPE` and stderr prefix (§3.3); update `test/guard.test.js` constant and any
  env test expectation; `docs/SECURITY.md` references; README/CLAUDE titles and commands
  (`/agentic-deal-scout:find-best-deal`, install command
  `claude plugin install agentic-deal-scout@agentic-deal-scout`). Add a guard test pinning the
  Claude skill's spawn reference (`SKILL.md:63`) to the exported `AGENT_TYPE` default (§5.2).
- Leave historical `docs/planning/DS-1..DS-3` and `.beads/DS-1..DS-3` text as written (audit trail).
  `abs-deal-scout` is a sibling repo and is **not** edited here; note its stale mention in the PR if
  still present.

### 3.6 R6 — docs

- `README.md`: title/description update, include OpenCode in install/requirements/usage; add an
  **OpenCode** section (install `{ "package": "<repo>/opencode" }`, `/reload`, skill/agent usage,
  browser MCP server config, `codemode: false` note if needed, test command). State explicitly that
  a static-fallback install has **no guard hooks** — only the agent's deny-all `permissions` grant.
  Update `README.md:177-179` ("One harness-supplied value" / `${CLAUDE_PLUGIN_ROOT}` only) to
  document the second placeholder: `${DEAL_SCOUT_ROOT}` in the OpenCode skill (plugin-substituted
  with the repo root; static fallback replaces it with the absolute repo root, forward slashes).
  Update the browser schema bullet list (`README.md:220-234`) to document `opencode_prefixes` as a
  required field (shape + unique across the prefix union) and extend "Swapping the browser"
  (`README.md:210-215`): current adapters are a one-line edit to the `permissions` block in
  `opencode/agents/deal-scout.md`; swapping for OpenCode requires editing that block (and, if
  Claude should switch too, the `tools:` block in `agents/deal-scout.md`).
- `opencode/README.md`: short package layout + install + what is native vs fallback, matching
  sibling bundle docs; repeat the no-guard-hooks static-fallback caveat.
- `docs/SECURITY.md`: add OpenCode hook mapping (pre/post), scope by session agent, OpenCode
  prefix naming, and a new residual **R13** (session lookup / live OpenCode behavior unverified);
  update title and manual checklist to new name/OpenCode.
- `CLAUDE.md`: title/description (`:1,3`) → `agentic-deal-scout` and "Claude Code and OpenCode
  plugin"; Layout (`:100-109`) add the `opencode/` package files and `test/opencode.test.js`.
- `docs/context/*`: Phase 5.6 refresh (canonical values + grep checklist in §10).

## 4. Change list

### 4.1 Files
Modified: `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `package.json`,
`CLAUDE.md`, `README.md`, `docs/SECURITY.md`, `scripts/policy.js`, `scripts/guard.js`,
`hooks/hooks.json`, `skills/find-best-deal/SKILL.md`, `browsers/chrome-devtools.json`,
`browsers/claude-in-chrome.json`, `test/guard.test.js`, `test/browser.test.js`,
`test/policy.test.js`, `docs/context/*` (Phase 5.6, contract + grep checklist §10).

New: `opencode/package.json`, `opencode/index.js`, `opencode/skills/find-best-deal/SKILL.md`,
`opencode/agents/deal-scout.md`, `opencode/README.md`, `test/opencode.test.js`,
`docs/planning/DS-4-opencode-plugin.md`, `.beads/DS-4/*`.

### 4.2 Explicitly not touched
- **`agents/deal-scout.md` and `skills/find-best-deal/SKILL.md`** — Claude Code copies stay as the
  Claude-specific source (frontmatter `tools:`, `${CLAUDE_PLUGIN_ROOT}`, foreground wording). The
  OpenCode copies live under `opencode/`. **Required rename edit:** `skills/find-best-deal/SKILL.md:63`
  must change `claude-deal-scout:deal-scout` → `agentic-deal-scout:deal-scout` (functional spawn
  namespace; pinned by the guard test in §5.2). `agents/deal-scout.md` has no old plugin name and is
  not edited.
- **`hooks/hooks.json`** — hook wiring stays Claude Code `PreToolUse`/`PostToolUse`; only its
  `description` string (`:2`) is updated for the new names (`agentic-deal-scout` /
  `agentic-deal-scout:deal-scout`).
- **`scripts/score.js`, `history.js`, `trust.js`, `report.js`, `sites/*.json`,
  `data/sale-calendar.json`** — deterministic core is harness-neutral and unchanged.
- **Historical `docs/planning/DS-1..DS-3` and `.beads/DS-1..DS-3`** — audit trail, left as written.
- **Sibling repos (`agentic-ai-artifacts`, `agentic-cross-review-impl-loop`, `agentic-keepawake`,
  `abs-deal-scout`)** — not edited; only their patterns/docs were sources.

## 5. Test strategy

### 5.1 What is genuinely at risk

| Risk | Coverage |
|---|---|
| OpenCode MCP names (`<server>_<tool>`) bypass or are denied by the old prefix logic | `test/policy.test.js` / `test/browser.test.js` cases for `checkTool` + `opencode_prefixes`; plugin `execute.before` tests use `chrome-devtools_list_pages` / `chrome-devtools_click`. |
| Guard leaks enforcement to other agents' MCP calls or stops applying to `deal-scout` | `test/opencode.test.js`: non-`deal-scout` session passes denied tool/URL; `deal-scout` session blocks them; hooks are registered in setup with no registry read, then env is set after setup to a broken browsers dir: a non-`deal-scout` call passes while a `deal-scout` call blocks (scope-before-load, per-call env paths). |
| Rename breaks Claude guard scope / selftest / skill spawn / metadata | `npm test` updates `test/guard.test.js` default and adds the skill-spawn pin (`skills/find-best-deal/SKILL.md:63` target equals exported `AGENT_TYPE`); `node scripts/guard.js selftest` must print `selftest OK: 60 cases` exactly (asserted in `test/guard.test.js`); `test/opencode.test.js` pins the DS-4 name/version metadata (§5.2); existing 176 tests stay green. |
| Skill/agent drift from the browser grant or model independence | `test/opencode.test.js` asserts registered skill content has substituted root and no old placeholders; agent permissions equal the §3.1 exact ordered full-list contract verbatim; no `model:` key in the static `opencode/agents/deal-scout.md` frontmatter or the registered agent. |
| Skill/agent wording still Claude-only or skill drops foreground spawn | Assert registered skill and static `opencode/skills/find-best-deal/SKILL.md` contain `subagent`, flat `deal-scout`, and `background: false` (§3.4); contain no `${CLAUDE_PLUGIN_ROOT}` / `claude-deal-scout:deal-scout`. |
| Session lookup fails or is absent (R13) | `test/opencode.test.js` pins the `sessionAgent` fail-open branches (§3.3): missing `sessionID`, absent/non-function `ctx.session.get`, and a throwing `get` all return untouched (allow) |
| Post landing scan blocked/ignored on OpenCode | `test/opencode.test.js`: off-allowlist URL in `event.result` causes `execute.after` to throw; allowed landing passes; `take_snapshot` result with third-party links is not scanned. |

### 5.2 New tests
- `test/policy.test.js` — `checkTool` accepts `chrome-devtools_list_pages` and returns bare
  `list_pages`; rejects `chrome-devtools_click`; rejects unconfigured `<server>_tool`; strips both
  `mcp__` and OpenCode prefixes.
- `test/browser.test.js` — shipped adapters carry exact `opencode_prefixes`; validate rejects a
  missing/empty/malformed `opencode_prefixes` (each malformed shape listed in §3.2), a
  Claude-prefix/OpenCode-prefix collision across adapters, and duplicate tool name across adapters
  still rejected; `validateBrowsers` returns the copied `opencode_prefixes` field; the OpenCode
  static agent grant is an exact ordered full-list match per the §3.1 contract (a dropped or
  reordered deny-all fails).
- `test/opencode.test.js` — stubbed `ctx` (skill/agent transforms, tool hooks, session.get):
  registration, root substitution, flat agent ID/mode, permissions equal the static frontmatter
  block verbatim, no `model:` key in the static `opencode/agents/deal-scout.md` frontmatter or the
  registered agent, skill foreground spawn (`background: false` contained), scoped pre/post guard
  behavior, hooks-registered-with-broken-registry (env set after setup) fails closed only for
  `deal-scout`, env seams read per call, non-deal-scout isolation, post landing block; `sessionAgent`
  fail-open branches (missing `sessionID`, absent/non-function `ctx.session.get`, throwing `get` →
  allow, §3.3/R13); DS-4 metadata pin: `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`,
  `package.json` names/versions/descriptions (`agentic-deal-scout`, `0.2.0`, both-harness
  description), `hooks/hooks.json:2` description names the new names, `opencode/package.json` is
  `opencode-agentic-deal-scout` @ `0.2.0`.
- `test/guard.test.js` — default `AGENT_TYPE` now `agentic-deal-scout:deal-scout`; existing
  `DEAL_SCOUT_AGENT_TYPE` seam still works; `skills/find-best-deal/SKILL.md:63` spawn reference
  equals the exported `AGENT_TYPE` default; selftest output matches `selftest OK: 60 cases` exactly
  (replaces the loose `/selftest OK/` match).

### 5.3 Not covered by any automated test
- Real OpenCode V2 server loading `plugin.setup`, Code Mode/direct MCP tool exposure, foreground
  `subagent` invocation and report delivery (`background: false` returns the report before scoring),
  actual `execute.before/after` error propagation and browser MCP calls. Verified by hand per
  `docs/SECURITY.md` manual checklist (OpenCode section) with the user's explicit go-ahead; a
  stubbed context cannot prove OpenCode's runtime semantics. GitHub/local rename is checked by
  `git remote -v`, `gh repo view`, and re-running tests from the new path.
- Amazon.in / Flipkart live extraction (unchanged from prior stories).

### 5.4 Negative control (required)
- Revert `checkTool`'s OpenCode prefix stripping → `test/policy.test.js` and plugin pre-hook
  allow tests fail (allowed `chrome-devtools_list_pages` becomes denied).
- Remove the session-agent scope check → non-deal-scout isolation test fails (denied tool throws).
- Remove `${DEAL_SCOUT_ROOT}` substitution → skill registration test fails (placeholder remains).
- Remove the `allow` permission entries from `opencode/agents/deal-scout.md` → the §3.1 grant-drift test fails (only deny rule).
- Remove the deny-all rule from `opencode/agents/deal-scout.md` (or move it after the allow entries) → the §3.1 grant-drift test fails.
- Remove or replace `background: false` in `opencode/skills/find-best-deal/SKILL.md` → the §5.1/§5.2 foreground-spawn assertion fails.
- Remove `evaluatePost` call → post landing block test fails (no throw).
- Revert default `AGENT_TYPE` to old name → `test/guard.test.js` default scope test fails.
- Revert `skills/find-best-deal/SKILL.md:63` spawn target to the old name → skill-spawn pin test fails.
Expected margin: each flips at least one assertion, not a timing/ordering flake.

## 6. Risk areas
- **R1 — OpenCode API/runtime mismatch.** Docs/sibling code are the source; plugin hooks use only
  observed sibling APIs (`ctx.skill.transform`, `ctx.agent.transform`, `ctx.tool.hook`,
  `ctx.session.get`). Live behavior (especially `execute` deny / Code Mode and post-hook throw) is
  unverified; document as a residual and keep the guard's fail-closed rule. Do **not** rely on the
  Claude-compat bridge.
- **R2 — `opencode_prefixes` broaden the tool policy accidentally.** Every shipped adapter must
  list prefixes that map to its own server names; `checkTool` must still reject any name not in
  the union allow list (validation shape and uniqueness invariant in §3.2). The in-product
  `guard.js selftest` matrix stays at its 60 cases (it exercises the CLI `evaluate` path; pinned
  exactly in §5.2); OpenCode `<server>_<tool>` cases live in `test/policy.test.js`,
  `test/browser.test.js` and `test/opencode.test.js` (§5.2).
- **R3 — Rename is repo-wide and changes Claude agent namespace.** Update guard default, Claude
  skill spawn target, hooks description, tests and docs together (§3.5 inventory); historical
  plans/beads untouched. Windows cannot reliably rename its own process cwd: do the GitHub/local
  rename from outside the repo root (§3.5 safe sequence), move/open the session at the new path,
  then verify `git remote -v`, `gh repo view`, tests and selftest from there.
- **R4 — Static OpenCode files drift from Claude copies or browser registry.** Keep the static
  permissions pinned by tests; the plugin's dynamic registration reads the OpenCode files, and the
  Claude files remain the Claude authority. No model pin in OpenCode files.
- **R5 — Windows paths.** Substitute `REPO_ROOT` with forward slashes in shell commands (same
  reason as existing `${CLAUDE_PLUGIN_ROOT}` skill note `SKILL.md:56-57`); use `fileURLToPath` for
  plugin root.

## 7. Beads (proposed split)

| # | Bead | Priority | Depends on | Purpose |
|---|---|---|---|---|
| 01 | `chore-rename-agentic-deal-scout` | P0 | — | Rename GitHub/local repo to `agentic-deal-scout` using the §3.5 safe sequence, update remote + About description, manifests/package/README/CLAUDE/SECURITY/hooks/SKILL.md/policy header names + descriptions, guard default/prefix, updated `test/guard.test.js` (default scope + skill-spawn pin). Largest/destructive; do first from outside the repo cwd. |
| 02 | `data-browser-opencode-prefixes` | P0 | — | Add `opencode_prefixes` to shipped browser adapters; extend `policy.js` validation (precise shape, union uniqueness, returned field) + `checkTool`; extend policy/browser tests. |
| 03 | `opencode-skill-and-agent` | P0 | 01, 02 | Add OpenCode-native `opencode/skills/find-best-deal/SKILL.md`, `opencode/agents/deal-scout.md`, `opencode/README.md`; static grant test. |
| 04 | `opencode-native-plugin` | P0 | 02, 03 | Export guard evaluators + `AGENT_TYPE`; add `opencode/package.json`, `opencode/index.js` (registration from static grant; hooks load registries per call after scope); `test/opencode.test.js` (registration, static no-model + foreground-spawn assertions, `sessionAgent` fail-open branches, DS-4 metadata pin per §5.2); run `npm test` + guard selftest exact 60-case assertion. |
| 05 | `docs-opencode-and-security` | P1 | 01, 03, 04 | README OpenCode/Claude dual install + usage + browser schema/swapping + `${DEAL_SCOUT_ROOT}` bullet, opencode README, SECURITY OpenCode hook surface/R13; confirm the metadata/version assertions from bead 04 are green. |

Bead 01 is the rename prerequisite; 02 is independent for policy; 03/04 build the OpenCode surface;
05 closes docs. Context-doc refresh is Phase 5.6, not a bead (same as DS-3).

## 8. Alternatives considered and rejected
- **Use the Claude Code-compat bridge** (`agentic-ai-artifacts/opencode/claude-code-compat.ts`).
  Rejected: its `PreToolUse` matcher/tool-name translation does not map OpenCode `<server>_<tool>`
  names to the `mcp__.*` guard contract, and it cannot express OpenCode's native per-agent MCP
  permissions; the native `opencode/` package is the proven sibling (`agentic-keepawake`) pattern.
- **Port `score.js`/`history.js`/`trust.js` to TypeScript or OpenCode tools.** Rejected: duplicate
  deterministic core, violates zero-deps/no-duplication; the skill invokes the same Node scripts.
- **Add a new OpenCode tool wrapper for report submission.** Rejected: unnecessary surface; the
  existing `report.js` CLI and skill prompt already work with shell, and the plugin only needs
  skill/agent/hooks.
- **Rename only the GitHub repo, keep plugin name `claude-deal-scout`.** Rejected: manifest, skill
  namespace and guard default would stay Claude-specific; user asked description accordingly.

## 9. Self-review

**Senior engineer.** Chose native `opencode/` package + OpenCode-native skill/agent files; reused
`policy.js`/`guard.js` pure decisions rather than duplicating policy; explicit `opencode_prefixes`
data keeps adding a browser a file. Rejected the compat bridge and new tool wrappers.

**QA engineer.** Most likely silent gap: OpenCode's real `execute.after` error semantics and Code
Mode tool exposure cannot be proven by stubs; add a manual OpenCode checklist and retain fail-closed
on any scoped error. Also test that hooks register without reading a registry and that scoping
happens before per-call adapter load, so a broken browser registry does not affect other agents.

**Security engineer.** New surface: OpenCode tool events and session lookup; guard still default
deny, path allowlist control, post landing scan, scoped agent. New side effect: browser registry
schema change (`opencode_prefixes`) must fail closed on bad/duplicate values. The OpenCode agent
permissions deny `*` then allow only one adapter's seven tools; guard is the mechanical backstop.
No credentials, network, persistence added. Live OpenCode hook behavior remains unverified (document
in SECURITY, matching existing H1/R11 honesty).

## 10. Context docs to refresh (Phase 5.6)

**Phase 5.6 obligation (unchanged):** after the code and docs land, refresh every file under
`docs/context/*` so it describes the post-DS-4 repo (Claude Code + OpenCode, `agentic-deal-scout`).
This section is a contract plus a grep rule, not a hand-maintained line list — line numbers shift
and duplicated counts/names drift.

**Canonical post-DS-4 values — each stated in one owning doc; every other doc points to it:**

| Fact | Canonical value | Owning doc (one home) |
|---|---|---|
| Test suite size | measured `npm test` result at Phase 5.6 across 9 `test/*.test.js` files (8 existing + `test/opencode.test.js`), recorded once | `docs/context/testing-and-quality.md` (`## Coverage` totals + per-file table) |
| In-product selftest | `selftest OK: 60 cases` (unchanged; OpenCode cases are unit tests, not selftest rows) | `docs/context/testing-and-quality.md` (selftest row) |
| Mutation / negative controls | 23 total = 14 existing (DS-1 1–8, DS-2 9–10, DS-3 11–14) + 9 DS-4 controls (§5.4) | `docs/context/testing-and-quality.md` (`## Negative controls`) |
| SECURITY residual risks | `R1–R13` (R13 = OpenCode session lookup / live behavior unverified, §3.6) | `docs/context/security-and-permissions.md` residual table |
| Browser registry schema | owning doc lists the fields incl. required `opencode_prefixes[]` | `docs/context/data-model.md:19` |
| Plugin/agent identity | `agentic-deal-scout` plugin, `agentic-deal-scout:deal-scout` agent, `/agentic-deal-scout:find-best-deal`; old name only in historical `docs/planning/DS-1..DS-3`, `.beads/DS-1..DS-3`, and rename notes | `docs/context/architecture.md` |
| OpenCode surface | `opencode/` package (`opencode/package.json`, `opencode/index.js`), `opencode/skills/find-best-deal/SKILL.md` (`${DEAL_SCOUT_ROOT}`, foreground `background: false`), `opencode/agents/deal-scout.md` (`permissions`, no `model:`), `test/opencode.test.js` | `docs/context/architecture.md` |

Every `Owning doc` cell names exactly one home; `INDEX.md` (its stack table + every module-table
row, including the `api-surface.md` row's "hook protocol / CLI entry points" description) links to
the owning doc rather than restating a fact. Collapse duplicated counts/names to pointers:
`INDEX.md`, `build-and-run.md` (test table), `conventions.md` (test file list + control count),
`glossary.md` (residual range + negative-control count) state a fact only in its owning doc and
link it rather than repeating the number.

**Grep refresh checklist — every hit in `docs/context/*`, `CLAUDE.md`, `README.md`,
`docs/SECURITY.md`, and `test/` must be updated or explicitly marked historical. Patterns target
the bare stale token, not a markdown-shaped phrase (backticks, bold, capitalisation and line-wrapping
vary), so review each hit rather than blind-replacing:**
- `claude-deal-scout` (old repo/plugin/agent name — not history)
- `Claude Code` (add OpenCode where the doc describes a harness-specific surface — plugin, install,
  hook, subagent, skill)
- `R12` and `R1.{0,4}R1[12]` (residual range → `R1–R13`; catches backticked `` `R1`–`R12` `` copies)
- `176`, `14.{0,4}controls`, `fourteen`, `14 mutation`, `14 specified`, `All fourteen`
  (test/control counts → canonical values above; `176` also matches line-link anchors like `#L176`)
- `tools:` (add the OpenCode `permissions` grant where the doc describes the subagent's grant —
  `glossary.md` "grant vs union", `api-surface.md`, `architecture.md`, `security-and-permissions.md`)
- `CLI entry` (add the OpenCode plugin JS hook surface and `opencode/` package)
- `restart Claude` (add the OpenCode `/reload` install path)
- `cached copy` (capitalised and line-wrapped too — correct to the measured checkout behavior,
  `README.md:244-248`)
- `DS-1.{0,6}DS-3|DS-1/DS-2/DS-3` (add DS-4)

**Known stale topics to cover (semantic omissions the token grep cannot express; verified this
round — file + topic only, no line numbers, so Phase 5.6 edits to these files cannot stale this
list):**
- `docs/context/api-surface.md` — intro lists only the Claude hook protocol + 3 CLI entry points;
  add the OpenCode plugin JS hook surface and `opencode/` package; hook/export/name updates
  (exported guard evaluators, `require.main` entry guard, session scope).
- `docs/context/glossary.md` — agent type, `opencode_prefixes`, "grant vs union" (`tools:` only
  today → add OpenCode `permissions`), residual range, DS-4 ticket/plan entries, control count.
- `docs/context/build-and-run.md` — new name, test count, selftest, an OpenCode install/reload
  section beside the Claude Code one (not Claude-only wording), env seams incl.
  `${DEAL_SCOUT_ROOT}` and OpenCode notes.
- `docs/context/INDEX.md` — name/description, OpenCode stack rows, module-table row for
  `api-surface.md` (must link to it, not restate its Claude-only "hook protocol + 3 CLI entry
  points"), DS-4 plan mention, DS-4 ticket mention, pointer-based counts, refresh note records the
  DS-4 pass/date and the **measured** module count (today's note says "the eleven existing
  modules"; do not copy a stale count — record what Phase 5.6 measures).
- `docs/context/architecture.md` — plugin purpose/version, OpenCode hook path, skill invocation
  ("Subagent (foreground)" → note OpenCode `background: false`), guard scope, config seams
  (`opencode/` + `opencode_prefixes`). Sole owning doc for plugin/agent identity and OpenCode
  surface detail.
- `docs/context/conventions.md` — env seams, stderr prefix, test file list (add
  `test/opencode.test.js`), R-range, control count, versions (incl. the two manifest versions).
- `docs/context/security-and-permissions.md` — two hook paths, scope gate, OpenCode residual R13
  row, `opencode_prefixes` schema/invariants, `R1–R13`.
- `docs/context/testing-and-quality.md` — 9th test file + measured counts, selftest stays 60,
  23-control list/table (14 existing + 9 DS-4), coverage note.
- `docs/context/workflows.md` — new entry point, OpenCode `background: false` foreground spawn
  wording, guard diagram label.
- `docs/context/data-model.md` — browser schema owning doc adds required `opencode_prefixes[]`;
  allowed tools note OpenCode `<server>_<tool>` actions.
- `docs/context/site-adapters.md` — untouched owner (sites only); browser schema belongs to
  `data-model.md`.
- `README.md` — the `${DEAL_SCOUT_ROOT}` placeholder bullet (§3.6).

## Change History

### v1 (draft)
Written against `origin/main@905ac22` (DS-1..DS-3 merged, 176 tests green) and the sibling
migrations in `agentic-keepawake`, `agentic-ai-artifacts`, and `agentic-cross-review-impl-loop`.

### v2 (round 1 triage)
Applied F1.1–F1.6: complete live old-name inventory + Claude skill spawn rename/pin test; declare
the OpenCode grant selector as the static `opencode/agents/deal-scout.md` permissions block (with
README schema/swapping/static-fallback caveat); move registry loads to hook callbacks after scope so
setup never reads a registry; precise `opencode_prefixes` validation/returned field; safe Windows
rename sequence with verified GitHub rename/description; concrete context-doc refresh line list.
No source code touched (plan document only).

### v3 (round 2 triage)
Applied F2.1–F2.3: replace the unfounded "OpenCode subagents always background / report on idle"
claim with the sibling-proven foreground `subagent` call (`background: false`, wait for returned
report) across §2 R2, §3.4 and §5.3; tighten the static-grant test to exact ordered full-list
equality (deny-all rule first, then one adapter's `opencode_prefixes` × `allow` entries) across
§2 R2, §3.1, §3.4, §5.1, §5.2 and add the §5.4 negative control for a dropped/reordered deny-all
rule; add the missing stale-copy line refs to §10 and `conventions.md:90` / `CLAUDE.md` updates to
§3.5 and §3.6. No source code touched (plan document only).

### v4 (round 3 triage)
Applied F3.1–F3.4. §10 replaced its hand-maintained line list with one canonical-values table
(measured test count across 9 files, selftest 60, 23 controls, R1–R13, schema owner, identity),
a grep refresh checklist, and the verified specific stale sites (including `api-surface.md:5-8`,
`glossary.md:71,86,89`, `build-and-run.md:20,31-32`, `INDEX.md:12-15,80-81` with the "eleven
existing modules" wording correction, `README.md:177-179` `${DEAL_SCOUT_ROOT}` added to §3.6);
added the missing test-trace assertions/controls (foreground `background: false` assertion + §5.4
control, `sessionAgent` fail-open branches, DS-4 metadata pin in `test/opencode.test.js`, static
`opencode/agents/deal-scout.md` no-`model:` assertion, exact `selftest OK: 60 cases` assertion, §6
R2 selftest/unit-test split); collapsed duplicated grant/spawn/validation rules to §3.1/§3.2/§3.4
pointers. No source code touched (plan document only).

### v5 (round 4 triage)
Applied F4.1–F4.2. §10 grep checklist now targets format-tolerant bare stale tokens (`R12`/`R1.{0,4}R1[12]`, `cached copy`, `14.{0,4}controls`, `Claude Code`, `tools:`, `CLI entry`, `restart Claude`, `DS-1.{0,6}DS-3`) and lists `INDEX.md`'s `api-surface.md` module row; "Known specific stale sites" collapsed to file + topic bullets (no line-number inventory); canonical-values table now names one owning doc per row (`architecture.md` owns plugin/agent identity and OpenCode surface detail, `INDEX.md` links). No source code touched (plan document only).
