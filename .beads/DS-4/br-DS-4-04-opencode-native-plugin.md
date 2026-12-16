# Bead br-DS-4-04: Add the native OpenCode plugin package and scoped guard hooks

**Plan Reference**: `docs/planning/DS-4-opencode-plugin.md` **v5**, §3.1 (native `opencode/` package
+ registration), §3.3 (shared guard decisions in `opencode/index.js` + guard refactor), §3.2
(`opencode_prefixes` policy already landed in br-DS-4-02), §5.1/§5.2 (OpenCode tests + metadata
pin), §5.3 (what no automated test covers), §5.4 (negative controls 2, 3, 6, 7, 9), §4.1/§4.2,
§6 R1/R5, §7 bead 04. Repo `D:\github\claude-deal-scout` (moved to `D:\github\agentic-deal-scout`
by br-DS-4-01).

- **Bead ID**: br-DS-4-04
- **Priority**: P0 (critical — this is the native OpenCode install and the only mechanical guard on
  OpenCode; without the `require.main` refactor the plugin would exit the OpenCode server on import)
- **Status**: done
- **Original Estimate**: 1h45m
- **Dependencies**: br-DS-4-01, br-DS-4-02, br-DS-4-03
- **Blocks**: br-DS-4-05
- **Commit**: `feat(DS-4): add native OpenCode plugin and scoped guard hooks (br-DS-4-04)`

## Description

Add the zero-dependency native OpenCode V2 package under `opencode/`, reusing the existing
deterministic guard decisions in-process instead of duplicating policy.

### 1. Refactor `scripts/guard.js` for safe import (minimal, CLI behavior preserved)

`scripts/guard.js` currently calls `main()` unconditionally at `:372` and has no exports, so
importing it from the plugin would run the CLI and call `process.exit`. (The `AGENT_TYPE` default
and stderr prefix rename landed in br-DS-4-01; do not redo them.)

- Guard entry with `if (require.main === module) main();` (replace the unconditional call at
  `:372`). Importing the module must not read stdin or exit.
- Export `{ evaluatePre, evaluatePost, collectUrls, AGENT_TYPE }` (add `module.exports`; other
  constants only if needed by tests). Preserve the existing signatures and return shapes:
  `evaluatePre(payload, adapters, browsers)` at `:91-112` returns
  `{ code, stdout, stderr }`; `evaluatePost(payload, adapters, browsers)` at `:134-165` returns
  `{ code: 0, stdout: JSON.stringify({ decision: 'block', reason }) }` on a block, otherwise
  `ALLOW`; `collectUrls` at `:115-132`.
- Preserve the CLI contract exactly: `node scripts/guard.js pre|post|selftest`, exit 0/2 semantics,
  and the 60-case selftest output `selftest OK: 60 cases` (`selftest` at `:293-329`).

### 2. `opencode/package.json` (create)

Zero-dependency ESM package, no `@opencode/plugin` dependency:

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

### 3. `opencode/index.js` (create — ESM)

- Compute `REPO_ROOT = path.resolve(dirname(fileURLToPath(import.meta.url)), "..")`; use
  `createRequire(import.meta.url)` to load the CommonJS scripts (`scripts/guard.js` must have the
  `require.main` guard above before this import is wired).
- Default export: `export default { id: "deal-scout", async setup(ctx) { ... } }`.
- Setup **must not read `sites/` or `browsers/`** (registration succeeds even with a broken
  registry; the registries are read only inside each hook callback).
- Read and parse the static OpenCode files created by br-DS-4-03:
  `opencode/skills/find-best-deal/SKILL.md` and `opencode/agents/deal-scout.md`, including their
  frontmatter (`name`, `description` for the skill; `name`, `description`, `mode`, and the
  `permissions` list for the agent). Parse the permissions list verbatim; **do not build or
  overwrite permissions from `browsers/*.json` at setup**.
- Register the skill with `ctx.skill.transform(editor => ...)`:
  - id/name `find-best-deal`; content is the skill body with every `${DEAL_SCOUT_ROOT}` replaced by
    `REPO_ROOT.replace(/\\/g, "/")` (forward slashes for Windows shell paths); `path` is the
    absolute `opencode/skills/find-best-deal/SKILL.md` path; `autoinvoke: true`.
  - use `editor.update` when `editor.get(id)` exists, else `editor.add` (sibling
    `agentic-keepawake/opencode/index.js` / `claude-code-compat.ts:306-323` pattern).
- Register the agent with `ctx.agent.transform(editor => ...)`:
  - `editor.update("deal-scout", agent => ...)` (or equivalent create-if-absent pattern from the
    sibling/bridge); set `id: "deal-scout"`, `name`, `description`, `mode: "subagent"`,
    `hidden: false`, `system` = body, and `permissions` = the parsed frontmatter list verbatim
    (deny-all first, then the seven `chrome-devtools_*` allows).
  - **Do not set `model`** — preserves model independence (`README.md:158-163`).
- Register tool hooks in setup: `ctx.tool.hook("execute.before", ...)` and
  `ctx.tool.hook("execute.after", ...)`. Hook registration reads no registry. Return a cleanup that
  disposes the hook registrations if the API returns disposers.
- Scope helper (exact behavior):
  ```js
  async function sessionAgent(ctx, event) {
    const sessionID = event?.sessionID || event?.session?.id;
    if (!sessionID || typeof ctx.session?.get !== "function") return undefined;
    try { return (await ctx.session.get({ sessionID }))?.agent; } catch { return undefined; }
  }
  ```
  Only `agent === "deal-scout"` is enforced. A missing sessionID, absent/non-function
  `ctx.session.get`, or throwing `get` returns `undefined` and leaves the call untouched (residual
  R13; document in br-DS-4-05). Other agents' calls are untouched.
- `execute.before` callback:
  1. Scope gate first: `if (await sessionAgent(ctx, event) !== "deal-scout") return;`.
  2. Resolve registry dirs **inside this callback** from the current env:
     `process.env.DEAL_SCOUT_SITES_DIR || path.join(REPO_ROOT, "sites")` and
     `process.env.DEAL_SCOUT_BROWSERS_DIR || path.join(REPO_ROOT, "browsers")` (same seam names as
     `scripts/guard.js:56-60`), then call `loadSites(sitesDir)` and `loadBrowsers(browsersDir)`.
     Registry loading happens **after** the scope return, so a broken registry fails closed only
     for `deal-scout` calls.
  3. Build `{ tool_name: event.tool, tool_input: event.input ?? {} }` and call
     `evaluatePre(payload, adapters, browsers)`.
  4. If `outcome.code === 2`, `throw new Error(reason)` (use `outcome.stderr` stripped of the
     `deal-scout guard:` prefix or verbatim). Any thrown error inside the scoped path propagates
     (fail closed); never catch and allow.
- `execute.after` callback:
  1. Same scope gate first.
  2. Resolve registry dirs/call loaders **inside this callback** on every call, same as before.
  3. Build `{ tool_name: event.tool, tool_response: event.result ?? event.error }` and call
     `evaluatePost(payload, adapters, browsers)`.
  4. If `outcome.stdout` parses to `{ decision: "block", reason }`, `throw new Error(reason)` so
     the tool result is discarded (OpenCode equivalent of the Claude PostToolUse block). Non-landing
     tools are returned untouched by `evaluatePost`'s existing `landing_check` gate
     (`scripts/guard.js:143-144`), so page-text tools are never scanned. Any thrown registry/policy
     error propagates fail-closed.

### 4. Tests — `test/opencode.test.js` (create) and `test/guard.test.js` (append one pin)

Use a stubbed OpenCode context (skills/agents/tool hooks/session lookup) driven like the sibling
`agentic-keepawake/opencode/selftest.mjs`, but under the repo's `node:test` convention. Tests:

- **Registration**: setup calls skill transform and agent transform, registers `execute.before` and
  `execute.after`, returns cleanup if applicable; no registry read occurs during setup.
- **Skill**: registered skill id `find-best-deal`, absolute `path`, `autoinvoke: true`, content has
  `REPO_ROOT` substituted with forward slashes and **no `${DEAL_SCOUT_ROOT}`** left; content contains
  `subagent`, flat `deal-scout`, `background: false`, and no `${CLAUDE_PLUGIN_ROOT}` /
  `claude-deal-scout:deal-scout`; update-existing and add-new editor paths both work.
- **Agent**: flat id `deal-scout`, `mode: "subagent"`, `hidden: false`, system body matches static
  file, registered `permissions` deep-equal the static frontmatter list verbatim; **no `model:` key**
  in static `opencode/agents/deal-scout.md` frontmatter or registered agent.
- **Scoped guard hooks**: with `deal-scout` session, a denied tool (`chrome-devtools_click`) and a
  denied URL (`evil.example.com`) throw from `execute.before`; allowed
  `chrome-devtools_list_pages` and allowlisted URL pass. With a non-`deal-scout` session (or missing
  session), denied tool/URL pass untouched.
- **Scope-before-load + per-call env**: after setup, set `DEAL_SCOUT_BROWSERS_DIR` (and/or
  `DEAL_SCOUT_SITES_DIR`) to a broken/missing dir; a non-`deal-scout` call passes while a
  `deal-scout` call throws/blocks. Change env between calls to prove paths are read per call, not
  captured at setup.
- **`execute.after`**: off-allowlist URL in `event.result` throws; allowed landing passes; a
  `take_snapshot` result containing third-party links is not scanned (landing_check gate).
- **`sessionAgent` fail-open branches (R13)**: missing `sessionID`, absent `ctx.session.get`,
  non-function `ctx.session.get`, and a throwing `get` all leave calls untouched.
- **DS-4 metadata pin**: `.claude-plugin/plugin.json` name/version/description
  (`agentic-deal-scout`, `0.2.0`, both-harness description), `.claude-plugin/marketplace.json`
  names/descriptions, `package.json` name/version/description (`agentic-deal-scout`, `0.2.0`),
  `hooks/hooks.json:2` description names the new plugin/agent names, `opencode/package.json` is
  `opencode-agentic-deal-scout` @ `0.2.0`.
- **`test/guard.test.js` (append one test — split adjustment)**: pin
  `skills/find-best-deal/SKILL.md:63` spawn target to the exported `AGENT_TYPE` default from
  `scripts/guard.js` (this export lands in this bead; see split note below). Do not change the
  rename/default-scope assertions added by br-DS-4-01. Also assert `require('../scripts/guard')`
  does not exit/emit CLI output (safe import).
- Run `node scripts/guard.js selftest` and verify exact `selftest OK: 60 cases` (the exact test
  assertion belongs to br-DS-4-01's `test/guard.test.js`; verify no regression).

> **Split/dependency adjustment (report in summary).** The plan's §7 table lists bead 04 as
> depending only on 02 and 03, but its metadata pin requires br-DS-4-01's renamed manifests and its
> `AGENT_TYPE` export is what makes the spawn pin test possible; hence dependencies are **01, 02,
> 03**. The skill-spawn pin test (plan §5.2) is placed here rather than in 01 because it imports
> `AGENT_TYPE`, which only becomes importable after this bead's `require.main` refactor. `test/guard.test.js`
> is touched additively by 01 (rename/scope/selftest assertions) and by this bead (spawn pin/appends).

## Rationale

OpenCode's native plugin API lets the same deterministic `evaluatePre`/`evaluatePost` decisions
enforce the allowlists in-process. The two critical safeguards are: (1) importing `guard.js` must
not run/exit the CLI, and (2) `opencode/index.js` must scope by session agent **before** loading
either registry, with env seams read per callback, so a broken registry fails closed only for
`deal-scout` and other agents' MCP calls are untouched. Tests stub the context; live runtime
semantics remain a documented residual, not a claim.

## Outcome Definition

- `node -e "require('./scripts/guard.js')"` (or ESM `createRequire` import) exits **0** without
  reading stdin, printing help, or calling `process.exit`; `node scripts/guard.js selftest` exits 0
  and prints exactly `selftest OK: 60 cases`.
- `npm test` exits **0**: all existing tests plus `test/opencode.test.js` and the appended guard pin
  pass; metadata pin passes; static grant and model/foreground assertions pass.
- With a broken browsers dir set **after** setup, a non-`deal-scout` call passes and a `deal-scout`
  call throws (scope-before-load).
- **Negative control (plan §5.4, control 2).** Remove the session-agent scope check → the
  non-`deal-scout` isolation test fails (a denied tool throws). Revert, confirm no diff, record
  failing test name.
- **Negative control (plan §5.4, control 3).** Remove `${DEAL_SCOUT_ROOT}` substitution → the
  skill-registration root test fails. Revert, confirm no diff, record failing test name.
- **Negative control (plan §5.4, control 6).** Remove/replace `background: false` in
  `opencode/skills/find-best-deal/SKILL.md` → the foreground-spawn assertion in
  `test/opencode.test.js` fails. Revert, confirm no diff, record failing test name.
- **Negative control (plan §5.4, control 7).** Remove the `evaluatePost` call from
  `execute.after` → the post landing-block test fails (no throw). Revert, confirm no diff, record
  failing test name.
- **Negative control (plan §5.4, control 9).** Revert `skills/find-best-deal/SKILL.md:63` spawn
  target to the old name → the skill-spawn pin test fails. Revert, confirm no diff, record failing
  test name.
- **Manual / recorded**: all negative-control failing test names and the safe-import check output
  → Review Notes. Explicitly state that real OpenCode V2 loading/Code Mode/`execute.after`
  semantics are **not** automated-tested (plan §5.3; manual checklist owned by br-DS-4-05).

## Test Specifications

- `test/opencode.test.js` (create): all cases listed in §4 above — registration, skill root
  substitution/foreground/no-old-placeholders, agent id/mode/permissions equality/no-model,
  scoped pre/post hooks, hooks-registered-with-broken-registry and per-call env seams,
  non-deal-scout isolation, post landing block + non-landing scan skip, `sessionAgent` fail-open
  branches, DS-4 metadata pin.
- `test/guard.test.js` (modify — append): spawn pin
  (`skills/find-best-deal/SKILL.md:63` target === exported `AGENT_TYPE` default); safe import of
  `scripts/guard.js` does not execute `main()`. Do not alter br-DS-4-01's assertions.
- **Manual / recorded**: negative controls 2, 3, 6, 7, 9; `npm test`; exact selftest output;
  safe-import check → Review Notes.
- **Not covered by automated test**: real OpenCode server loading `plugin.setup`, Code Mode/direct
  MCP exposure, foreground `subagent` report delivery, real `execute.before/after` error
  propagation and browser calls (plan §5.3; manual checklist in br-DS-4-05).

## Files to Touch

- `scripts/guard.js` (modify — `if (require.main === module) main();`; export
  `evaluatePre`, `evaluatePost`, `collectUrls`, `AGENT_TYPE`; keep CLI behavior)
- `opencode/package.json` (create — ESM package manifest, zero deps)
- `opencode/index.js` (create — ESM default `{ id, async setup(ctx) }`, skill/agent transforms,
  scoped tool hooks)
- `test/opencode.test.js` (create — stubbed-context suite + metadata pin)
- `test/guard.test.js` (modify — append exported `AGENT_TYPE` spawn pin and safe-import assertion)

## Review Notes

- Refactored `scripts/guard.js` to run `main()` only under `require.main === module` and export
  `{ AGENT_TYPE, evaluatePre, evaluatePost, collectUrls }`; CLI contract and 60-case selftest intact.
- Added `opencode/package.json` (ESM, private, zero deps, exports `./index.js`, name/version pinned)
  and `opencode/index.js` (default `{ id: "deal-scout", setup }`): parses the static OpenCode skill
  and agent files, registers skill with repo-root substitution, registers agent verbatim with static
  permissions/no `model`, and wires scoped `execute.before`/`execute.after` hooks. Registry dirs are
  resolved per callback after the `sessionAgent` scope gate; setup reads no registry. Returns cleanup
  disposing hook registrations.
- Added `test/opencode.test.js` (stubbed OpenCode context) covering registration, root substitution,
  update-existing skill path, agent fields/static permissions/no-model, scoped pre/post policy,
  scope-before-load/per-call env, post landing blocks and non-landing skip, session-lookup fail-open
  branches, and the DS-4 metadata pin. Appended guard spawn pin + safe-import tests to
  `test/guard.test.js`.
- Also fixed a prose occurrence of the literal `${DEAL_SCOUT_ROOT}` inside
  `opencode/skills/find-best-deal/SKILL.md` (exposed by control 6's output): replacing every token
  turned the sentence into the repo path. The prose now says "root placeholder"; the three shell
  commands still contain the real token.
- Verified: `npm test` → 199/199 pass; `node scripts/guard.js selftest` → exit 0,
  `selftest OK: 60 cases`; `node -e "require('./scripts/guard.js')"` exits 0 with no output.
- Negative controls: (2) removing session scope made `execute.before scopes to deal-scout...` fail;
  (3) removing root substitution made `the registered skill substitutes...` fail; (6) changing
  `background: false` to `true` made the same registered-skill assertion fail; (7) removing post
  block handling made `execute.after blocks off-allowlist landings...` fail with `Missing expected
  rejection`; (9) reverting the Claude skill spawn target made `the Claude skill spawn target matches
  the exported guard default scope` fail. All restored, diff clean.
- Live OpenCode V2 loading, Code Mode/direct MCP exposure, foreground `subagent` report delivery and
  real `execute.before/after` error propagation remain unverified by automated tests (residual R13,
  manual checklist in br-DS-4-05).
