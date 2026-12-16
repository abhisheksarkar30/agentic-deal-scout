<!-- version=1, status=planning -->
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
| R2 | OpenCode-native skill and `deal-scout` subagent, model-independent, with the same read-only scope. | Claude skill spawns `claude-deal-scout:deal-scout` foreground (`SKILL.md:63-64`) and uses `${CLAUDE_PLUGIN_ROOT}`; Claude agent grant is frontmatter `tools: mcp__chrome-devtools__…` (`agents/deal-scout.md:4`). OpenCode agents use flat IDs, `mode: subagent`, `permissions` (deny `*` then allow exact actions), and MCP tool action names `<server>_<tool>`; OpenCode subagents always run in background and report back. | Add `opencode/skills/find-best-deal/SKILL.md` and `opencode/agents/deal-scout.md` (V2 frontmatter, no `model:` key). Plugin reads and registers both dynamically (`ctx.skill.transform` / `ctx.agent.transform`), substituting the repo root for `${DEAL_SCOUT_ROOT}` in the skill and generating the agent's permissions from the configured browser adapter's OpenCode prefixes. |
| R3 | Preserve the mechanical guard on OpenCode: default-deny browser tool allowlist, URL/path allowlist, post-landing scan, scoped to `deal-scout`. | `scripts/guard.js:32` scopes to `claude-deal-scout:deal-scout` and exits 2 on any error (`:181-184`); `evaluatePre` (`:91-112`) reads `tool_name` + `tool_input.url`; `evaluatePost` (`:134-165`) scans `tool_response` for URLs; `scripts/policy.js:73-90` `checkTool` strips only `prefixes` (`mcp__…__`) and `:126-156` `checkUrl` is the URL control. `guard.js` runs `main()` unconditionally on import (`:372`), so the plugin cannot reuse it in-process yet. | Extend browser adapters with `opencode_prefixes` (and `checkTool` strips them too). Export `evaluatePre` / `evaluatePost` from `guard.js` and run `main()` only under `require.main === module`. In `opencode/index.js`, register `ctx.tool.hook("execute.before")` and `execute.after`: resolve the session agent with `ctx.session.get({sessionID})`; enforce only when agent === `"deal-scout"`; throw on block (before and after) so OpenCode returns an error instead of the off-allowlist page. Any failure inside the scoped path propagates as a block. |
| R4 | Tests prove the OpenCode wiring, policy extension, grant and rename. | Existing suite is 176 tests over `test/*.test.js` (`npm test`). No OpenCode test; no test for OpenCode prefixes; `test/browser.test.js:63-88` checks the Claude agent grant only; `test/guard.test.js:11` hardcodes the old agent type. | Add `test/opencode.test.js` with stubbed OpenCode context (skills/agents/tool hooks/session lookup), extend `test/browser.test.js` + `test/policy.test.js` for `opencode_prefixes` and `<server>_<tool>` names, update `test/guard.test.js` for the renamed default scope. |
| R5 | Rename repo/plugin to `agentic-deal-scout` and descriptions to cover both harnesses. | Current name in `.claude-plugin/plugin.json:2`, `.claude-plugin/marketplace.json:2,9`, `package.json:2,5`, `README.md:1,21,37`, `CLAUDE.md:1`, `docs/SECURITY.md:1`, `scripts/guard.js:32,65,182`, `test/guard.test.js:11`, and live context docs; old name is Claude-specific. | Rename GitHub repo + local checkout to `agentic-deal-scout`, update remote; rename plugin/marketplace/package names and descriptions to "Claude Code and OpenCode"; update guard default agent type to `agentic-deal-scout:deal-scout`; update live docs; leave historical plans/beads and old `.beads` records untouched. |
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
     frontmatter (`name`, `description`, `mode` for the agent; `name`, `description` for the skill).
  2. `ctx.skill.transform(editor => ...)`: add/update skill id `find-best-deal` with content =
     skill body with `${DEAL_SCOUT_ROOT}` replaced by `REPO_ROOT.replace(/\\/g, "/")`, `path` =
     absolute SKILL.md path, `autoinvoke: true`. Use `editor.update` when `editor.get(id)` exists,
     else `editor.add` (same pattern as `agentic-keepawake` / `claude-code-compat.ts:306-323`).
  3. `ctx.agent.transform(editor => ...)`: `editor.update("deal-scout", agent => ...)` creates the
     subagent if absent (`agentic-keepawake`/bridge pattern). Set `id: "deal-scout"`, `name`,
     `description`, `mode: "subagent"`, `hidden: false`, `system: body`. Set `permissions` from
     `permissionsFor(...)` (below). **Do not set `model`** — preserves the repo's model independence
     (`README.md:158-163`).
  4. Register tool hooks (R3, §3.3). Return cleanup disposing hook registrations if returned.
- `opencode/selftest.mjs` is not required separately: tests live in `test/opencode.test.js` (repo
  convention, `npm test`); the stub context is the same driver shape as the sibling selftest.

**Permissions helper.** `opencode/index.js` reads `browsers/*.json` through `loadBrowsers` and builds
an OpenCode `permissions` array for the granted adapter (`chrome-devtools` by default, mirroring
`agents/deal-scout.md:4`):
```js
[
  { action: "*", resource: "*", effect: "deny" },
  // for each opencode_prefix of the adapter, for each allow tool:
  { action: `${prefix}${tool}`, resource: "*", effect: "allow" },
]
```
Per OpenCode permissions docs, MCP action names are `<server>_<tool>` and hyphens survive, so
`chrome-devtools_list_pages` is the action. Denying `*` also denies `execute`, which per OpenCode
permissions docs removes Code Mode and lists MCP tools directly while nested tools still enforce
their rules (live behavior is in §5.3). `opencode/agents/deal-scout.md` carries the same permissions
for static/fallback install; `test/opencode.test.js` asserts exact equality with one shipped
adapter's `opencode_prefixes` × `allow`, failing loudly on drift (mirrors
`test/browser.test.js:63-88`).

### 3.2 R3 (registry half) — OpenCode MCP names in `browsers/*.json`

Modify `browsers/chrome-devtools.json` and `browsers/claude-in-chrome.json` to add:
- `chrome-devtools.json`: `"opencode_prefixes": ["chrome-devtools_"]`
- `claude-in-chrome.json`: `"opencode_prefixes": ["claude-in-chrome_", "Claude_Browser_"]`

(The values are the existing server prefixes without the Claude `mcp__`/trailing `__` wrapper;
OpenCode names tools `<server>_<tool>` per its MCP docs.)

`scripts/policy.js`:
- Add `isOpenCodePrefix(v)`: non-empty string ending in `_`, no `__` needed; require
  `opencode_prefixes` in `validateBrowsers` as a `isUniqueStringList` (same helper as `prefixes` at
  `:324-326`), and reject a duplicate OpenCode prefix across adapters (same uniqueness invariant as
  `seenPrefixes` at `:367-372`). Keep the existing per-adapter and cross-adapter invariants.
- `checkTool(tool, browsers)` (`:73-90`): strip any prefix from `b.prefixes` **or**
  `b.opencode_prefixes`; keep the `includes('__')` unknown-prefix denial and the allow-set check.
  Bare names remain accepted so existing Claude/selftest callers and unit tests are unchanged.
- `browserEntry` synthetic fixtures in `test/browser.test.js` gain `opencode_prefixes`; shipped
  adapter tests assert both prefix lists are derived from the same server names and that
  `checkTool("chrome-devtools_list_pages")` resolves to bare `list_pages` while
  `checkTool("chrome-devtools_click")` is denied.

### 3.3 R3 (hook half) — shared guard decisions in `opencode/index.js`

`scripts/guard.js` refactor (minimal, preserves CLI behavior):
- Change `const AGENT_TYPE = process.env.DEAL_SCOUT_AGENT_TYPE || 'agentic-deal-scout:deal-scout'`
  (R5 rename; `test/guard.test.js:11` updated).
- Rename stderr prefix `claude-deal-scout guard:` → `deal-scout guard:` at `:65` and `:182`
  (update any exact assertions/docs in the same bead).
- Guard `main()` with `if (require.main === module) main();` and export
  `{ evaluatePre, evaluatePost, collectUrls }` (plus existing constants only if tests need them).
  `evaluatePre`/`evaluatePost` keep their current signatures and return shapes (`{code, stdout,
  stderr}` / `{code:0, stdout: JSON decision}`), so the 60-case CLI selftest and existing spawned
  tests stay the contract.
- `opencode/index.js` resolves dirs with the existing test seams:
  `process.env.DEAL_SCOUT_SITES_DIR || path.join(ROOT, "sites")`, same for
  `DEAL_SCOUT_BROWSERS_DIR` (`guard.js:56-60`), and loads `loadSites`/`loadBrowsers`.
- Scope helper:
  ```js
  async function sessionAgent(ctx, event) {
    const sessionID = event?.sessionID || event?.session?.id;
    if (!sessionID || typeof ctx.session?.get !== "function") return undefined;
    try { return (await ctx.session.get({ sessionID }))?.agent; } catch { return undefined; }
  }
  ```
  Only `agent === "deal-scout"` is enforced; other agents' calls are untouched, and adapter loading
  happens **after** the scope check (matching `guard.js:350-354`). A session lookup failure is
  treated as unknown/not-deal-scout; residual documented in `docs/SECURITY.md` alongside R1/R3.
- `execute.before`: build `{ tool_name: event.tool, tool_input: event.input ?? {} }` and call
  `evaluatePre(payload, loadSites(SITES_DIR), loadBrowsers(BROWSERS_DIR))`. If `outcome.code === 2`,
  `throw new Error(reason)` (strip the `deal-scout guard:` prefix from stderr or use it verbatim).
  Any thrown error inside the scoped path propagates (fail closed); do not catch and allow.
- `execute.after`: build `{ tool_name: event.tool, tool_response: event.result ?? event.error }`,
  call `evaluatePost(...)`. If `outcome.stdout` parses to `{ decision: "block", reason }`, throw
  `new Error(reason)` so the tool result is discarded (the OpenCode equivalent of the Claude
  PostToolUse block). Non-landing tools are returned untouched by `evaluatePost`'s existing
  `landing_check` gate (`guard.js:143-144`), so page-text tools are never scanned.
- `opencode/index.js` must not import `scripts/guard.js` without the `require.main` guard (it would
  exit the server); the guard refactor is therefore a dependency of the plugin bead.

### 3.4 R2 — OpenCode-native skill and subagent files

`opencode/skills/find-best-deal/SKILL.md`:
- Frontmatter `name: find-best-deal`, `description:` same user-facing intent as
  `skills/find-best-deal/SKILL.md:2-4`, no Claude-only `tools:` or model field.
- Body adapted from `skills/find-best-deal/SKILL.md` with only harness differences:
  - shell paths use `${DEAL_SCOUT_ROOT}/scripts/...` (plugin substitutes the absolute repo root at
    registration; static fallback uses the same token and README says to replace it);
  - spawn the flat `deal-scout` subagent via OpenCode's `subagent` tool, noting OpenCode runs
    subagents in background and delivers the report on idle; wait for that report before scoring;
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
- Static copy is a fallback; dynamic registration reads this file's body/description, while
  permissions are generated from `browsers/*.json` and the test pins the static permissions equal.

### 3.5 R5 — rename to `agentic-deal-scout`

- GitHub: `gh repo rename agentic-deal-scout` (owner `abhisheksarkar30`); local directory rename
  `D:\github\claude-deal-scout` → `D:\github\agentic-deal-scout`; `git remote set-url origin
  https://github.com/abhisheksarkar30/agentic-deal-scout.git`; move the OpenCode session working
  directory to the new path before editing further.
- Manifests: `.claude-plugin/plugin.json` `name: "agentic-deal-scout"`, version bump (0.1.14 →
  0.2.0), description "Read-only shopping research for Claude Code and OpenCode: …";
  `.claude-plugin/marketplace.json` name + plugin entry name/description; `package.json` name
  `agentic-deal-scout`, version 0.2.0, description.
- Guard default `AGENT_TYPE` and stderr prefix (§3.3); update `test/guard.test.js` constant and any
  env test expectation; `docs/SECURITY.md` references; README/CLAUDE titles and commands
  (`/agentic-deal-scout:find-best-deal`, install command
  `claude plugin install agentic-deal-scout@agentic-deal-scout`).
- Leave historical `docs/planning/DS-1..DS-3` and `.beads/DS-1..DS-3` text as written (audit trail).
  `abs-deal-scout` is a sibling repo and is **not** edited here; note its stale mention in the PR if
  still present.

### 3.6 R6 — docs

- `README.md`: title/description update, include OpenCode in install/requirements/usage; add an
  **OpenCode** section (install `{ "package": "<repo>/opencode" }`, `/reload`, skill/agent usage,
  browser MCP server config, `codemode: false` note if needed, static fallback caveat, test command).
- `opencode/README.md`: short package layout + install + what is native vs fallback, matching
  sibling bundle docs.
- `docs/SECURITY.md`: add OpenCode hook mapping (pre/post), scope by session agent, OpenCode
  prefix naming, the new residual (session lookup/live OpenCode behavior unverified), update title
  and manual checklist to new name/OpenCode.
- `docs/context/*`: Phase 5.6 refresh (running list §11).

## 4. Change list

### 4.1 Files
Modified: `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `package.json`,
`CLAUDE.md`, `README.md`, `docs/SECURITY.md`, `scripts/policy.js`, `scripts/guard.js`,
`browsers/chrome-devtools.json`, `browsers/claude-in-chrome.json`, `test/guard.test.js`,
`test/browser.test.js`, `test/policy.test.js`, `docs/context/*` (Phase 5.6).

New: `opencode/package.json`, `opencode/index.js`, `opencode/skills/find-best-deal/SKILL.md`,
`opencode/agents/deal-scout.md`, `opencode/README.md`, `test/opencode.test.js`,
`docs/planning/DS-4-opencode-plugin.md`, `.beads/DS-4/*`.

### 4.2 Explicitly not touched
- **`agents/deal-scout.md` and `skills/find-best-deal/SKILL.md`** — Claude Code copies stay as the
  Claude-specific source (frontmatter `tools:`, `${CLAUDE_PLUGIN_ROOT}`, foreground wording). Only
  rename-driven live references inside them change if the plugin name appears; the OpenCode copies
  live under `opencode/`.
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
| Guard leaks enforcement to other agents' MCP calls or stops applying to `deal-scout` | `test/opencode.test.js`: non-`deal-scout` session passes denied tool/URL; `deal-scout` session blocks them; scoping happens before adapter loading (broken adapter does not affect other agents). |
| Rename breaks Claude guard scope / selftest | `npm test` updates `test/guard.test.js` default; `node scripts/guard.js selftest` must still print `selftest OK: 60 cases`; existing 176 tests stay green. |
| Skill/agent drift from the browser grant or model independence | `test/opencode.test.js` asserts registered skill content has substituted root and no old placeholders; agent permissions equal exactly one shipped adapter's OpenCode action set; no `model` set; static frontmatter permissions equal generated permissions. |
| Skill/agent wording still Claude-only | Assert registered skill contains `subagent`, flat `deal-scout`, no `${CLAUDE_PLUGIN_ROOT}` / `claude-deal-scout:deal-scout`; static files same. |
| Post landing scan blocked/ignored on OpenCode | `test/opencode.test.js`: off-allowlist URL in `event.result` causes `execute.after` to throw; allowed landing passes; `take_snapshot` result with third-party links is not scanned. |

### 5.2 New tests
- `test/policy.test.js` — `checkTool` accepts `chrome-devtools_list_pages` and returns bare
  `list_pages`; rejects `chrome-devtools_click`; rejects unconfigured `<server>_tool`; strips both
  `mcp__` and OpenCode prefixes.
- `test/browser.test.js` — shipped adapters carry exact `opencode_prefixes`; validate rejects a
  missing/empty/malformed `opencode_prefixes`, duplicate OpenCode prefix across adapters, and
  duplicate tool name across adapters still rejected; the OpenCode static agent grant matches
  exactly one shipped adapter using `opencode_prefixes` × `allow`.
- `test/opencode.test.js` — stubbed `ctx` (skill/agent transforms, tool hooks, session.get):
  registration, root substitution, flat agent ID/mode, permissions, no model, scoped pre/post
  guard behavior, fail-closed broken registry under `deal-scout`, env test seams, non-deal-scout
  isolation, post landing block.
- `test/guard.test.js` — default `AGENT_TYPE` now `agentic-deal-scout:deal-scout`; existing
  `DEAL_SCOUT_AGENT_TYPE` seam still works; selftest remains 60 cases.

### 5.3 Not covered by any automated test
- Real OpenCode V2 server loading `plugin.setup`, Code Mode/direct MCP tool exposure, actual
  `execute.before/after` error propagation and browser MCP calls. Verified by hand per
  `docs/SECURITY.md` manual checklist (OpenCode section) with the user's explicit go-ahead; a
  stubbed context cannot prove OpenCode's runtime semantics. GitHub/local rename is checked by
  `git remote -v`, `gh repo view`, and re-running tests from the new path.
- Amazon.in / Flipkart live extraction (unchanged from prior stories).

### 5.4 Negative control (required)
- Revert `checkTool`'s OpenCode prefix stripping → `test/policy.test.js` and plugin pre-hook
  allow tests fail (allowed `chrome-devtools_list_pages` becomes denied).
- Remove the session-agent scope check → non-deal-scout isolation test fails (denied tool throws).
- Remove `${DEAL_SCOUT_ROOT}` substitution → skill registration test fails (placeholder remains).
- Remove the generated `allow` permissions → registration/permissions test fails (only deny rule).
- Remove `evaluatePost` call → post landing block test fails (no throw).
- Revert default `AGENT_TYPE` to old name → `test/guard.test.js` default scope test fails.
Expected margin: each flips at least one assertion, not a timing/ordering flake.

## 6. Risk areas
- **R1 — OpenCode API/runtime mismatch.** Docs/sibling code are the source; plugin hooks use only
  observed sibling APIs (`ctx.skill.transform`, `ctx.agent.transform`, `ctx.tool.hook`,
  `ctx.session.get`). Live behavior (especially `execute` deny / Code Mode and post-hook throw) is
  unverified; document as a residual and keep the guard's fail-closed rule. Do **not** rely on the
  Claude-compat bridge.
- **R2 — `opencode_prefixes` broaden the tool policy accidentally.** Every shipped adapter must
  list prefixes that map to its own server names; `checkTool` must still reject any name not in
  the union allow list. Keep the adversarial selftest matrix plus new OpenCode cases.
- **R3 — Rename is repo-wide and changes Claude agent namespace.** Update guard default + tests +
  docs together; historical plans/beads untouched. Renaming the local directory changes the session
  cwd — move the session to the new path before continuing; verify tests from the new path.
- **R4 — Static OpenCode files drift from Claude copies or browser registry.** Keep the static
  permissions pinned by tests; the plugin's dynamic registration reads the OpenCode files, and the
  Claude files remain the Claude authority. No model pin in OpenCode files.
- **R5 — Windows paths.** Substitute `REPO_ROOT` with forward slashes in shell commands (same
  reason as existing `${CLAUDE_PLUGIN_ROOT}` skill note `SKILL.md:56-57`); use `fileURLToPath` for
  plugin root.

## 7. Beads (proposed split)

| # | Bead | Priority | Depends on | Purpose |
|---|---|---|---|---|
| 01 | `chore-rename-agentic-deal-scout` | P0 | — | Rename GitHub/local repo to `agentic-deal-scout`, update remote, manifests/package/README/CLAUDE/SECURITY names + descriptions, guard default/prefix, tests for the new name. Largest/destructive; do first, then move session cwd. |
| 02 | `data-browser-opencode-prefixes` | P0 | — | Add `opencode_prefixes` to shipped browser adapters; extend `policy.js` validation + `checkTool`; extend policy/browser tests. |
| 03 | `opencode-skill-and-agent` | P0 | 01, 02 | Add OpenCode-native `opencode/skills/find-best-deal/SKILL.md`, `opencode/agents/deal-scout.md`, `opencode/README.md`; static grant test. |
| 04 | `opencode-native-plugin` | P0 | 02, 03 | Export guard evaluators; add `opencode/package.json`, `opencode/index.js` (registration + hooks); `test/opencode.test.js`; run `npm test` + guard selftest. |
| 05 | `docs-opencode-and-security` | P1 | 01, 03, 04 | README OpenCode/Claude dual install + usage, SECURITY OpenCode hook surface/residuals, version bumps verify. |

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
on any scoped error. Also test that scoping happens before adapter load so a broken browser registry
does not affect other agents.

**Security engineer.** New surface: OpenCode tool events and session lookup; guard still default
deny, path allowlist control, post landing scan, scoped agent. New side effect: browser registry
schema change (`opencode_prefixes`) must fail closed on bad/duplicate values. The OpenCode agent
permissions deny `*` then allow only one adapter's seven tools; guard is the mechanical backstop.
No credentials, network, persistence added. Live OpenCode hook behavior remains unverified (document
in SECURITY, matching existing H1/R11 honesty).

## 10. Context docs to refresh (running list)
- `docs/context/build-and-run.md:35-39` — claims hooks run from the cached copy; `README.md:244-248`
  records directory-marketplace hooks run from checkout → correct to the measured behavior.
- `docs/context/INDEX.md:1,21,23` — title/stacks/commands name `claude-deal-scout` and Claude Code
  only → update to `agentic-deal-scout`, Claude Code + OpenCode, OpenCode package and tests.
- `docs/context/architecture.md:42-75,127,175` — skill invocation, guard scope/default agent type,
  hook mechanism, config seams → update for OpenCode plugin + `opencode/` + `opencode_prefixes`.
- `docs/context/api-surface.md:12-38,70,110-123` — hook protocol only Claude Code; add OpenCode
  hooks/session scope and `opencode/` package; update error prefix/agent type.
- `docs/context/conventions.md:58-59,90,126-138` — env seams, stderr prefix, test file list,
  branch/version text → add OpenCode conventions and new test file.
- `docs/context/security-and-permissions.md:14-16,29-57,66-98` — two harness hook paths, scope
  gate, OpenCode residual R13, `browsers/*.json` schema → refresh.
- `docs/context/testing-and-quality.md` — 176 tests / 8 files, guard selftest, new
  `test/opencode.test.js` and OpenCode cases → update counts and coverage.
- `docs/context/workflows.md:11,61` — entry point + guard diagram/how to run on OpenCode → update.
- `docs/context/glossary.md:67` — `agent_type` default old name → new name and OpenCode scope.
- `docs/context/data-model.md` — report schema unchanged; only if `opencode_prefixes`/OpenCode
  data references belong (likely document in site/browser adapter context instead).
- `docs/context/site-adapters.md` / `INDEX.md` modules — browser adapter schema now has
  `opencode_prefixes`; verify owning doc.

## Change History

### v1 (draft)
Written against `origin/main@905ac22` (DS-1..DS-3 merged, 176 tests green) and the sibling
migrations in `agentic-keepawake`, `agentic-ai-artifacts`, and `agentic-cross-review-impl-loop`.
