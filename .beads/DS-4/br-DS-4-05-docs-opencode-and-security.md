# Bead br-DS-4-05: Document OpenCode installation, browser schema, and security surface

**Plan Reference**: `docs/planning/DS-4-opencode-plugin.md` **v5**, §3.6 (docs), §3.1/§3.4 (static
fallback caveat, grant selector, permissions/no-model), §3.2 (`opencode_prefixes` schema), §5.3
(manual checklist for unverified OpenCode runtime), §4.1/§4.2 (files / not-touched), §6 R1/R4,
§7 bead 05, §10 (context-doc refresh is Phase 5.6 and **not** this bead). Repo
`D:\github\claude-deal-scout` (moved to `D:\github\agentic-deal-scout` by br-DS-4-01).

- **Bead ID**: br-DS-4-05
- **Priority**: P1 (high — operators and users need the OpenCode install path, browser schema, and
  the honest static-fallback/residual caveats before relying on the OpenCode surface)
- **Status**: done
- **Original Estimate**: 1h
- **Dependencies**: br-DS-4-01, br-DS-4-03, br-DS-4-04
- **Blocks**: None
- **Commit**: `docs(DS-4): document OpenCode install, schema, and security surface (br-DS-4-05)`

## Description

Close the OpenCode story in user-facing docs. Rename/dual-harness wording already landed in
br-DS-4-01; this bead adds the OpenCode-specific documentation, schema/swapping text, security
surface/residual, and package README. **Do not touch `docs/context/*`** — the plan's §10 Phase 5.6
refresh is a separate post-bead obligation, not this bead (same as DS-3).

### 1. `README.md` (modify)

- Update install/requirements/usage so both harnesses are covered (the title/description and
  renamed Claude commands already landed in br-DS-4-01; make the Claude install wording accurately
  dual-harness rather than Claude-only).
- Add an **OpenCode** section documenting:
  - install via OpenCode plugin config `{ "package": "<repo>/opencode" }` (or the installed
    package path form per `opencode/README.md`), then `/reload`;
  - skill/subagent usage and the foreground `deal-scout` research flow;
  - browser MCP server configuration (Chrome DevTools MCP default; `codemode: false` note if
    needed for direct MCP tools);
  - test command (`npm test`; `node scripts/guard.js selftest` where applicable);
  - **explicit caveat:** a static-fallback install has **no guard hooks** — only the agent's
    deny-all `permissions` grant. The dynamic plugin install supplies the scoped `execute.before` /
    `execute.after` guard hooks.
- Update the placeholder documentation at `README.md:177-179` to cover the second placeholder:
  `${DEAL_SCOUT_ROOT}` in `opencode/skills/find-best-deal/SKILL.md` is substituted by the plugin
  with the absolute repo root using forward slashes; static fallback users replace it with the
  absolute repo root (forward slashes). Keep `${CLAUDE_PLUGIN_ROOT}` documented for Claude Code.
- Update browser schema/swapping docs:
  - browser schema bullet list (`README.md:220-234`) documents required `opencode_prefixes` as
    `<server>_` form (length >1, ends `_`, no `__`) and uniqueness across the union of `prefixes` and
    `opencode_prefixes`; state it is required and malformed/duplicate values fail closed.
  - "Swapping the browser" (`README.md:210-215`): with the shipped adapters, OpenCode is a one-line
    edit to the `permissions` block in `opencode/agents/deal-scout.md` (`{ action: "<server>_<tool>",
    resource: "*", effect: allow }` entries after the deny-all rule); if Claude should switch too,
    also edit `tools:` in `agents/deal-scout.md`. Adding a new browser is adding `browsers/<id>.json`
    with `opencode_prefixes`, then updating both grant files as applicable.
  - Mention model independence covers OpenCode (`opencode/agents/deal-scout.md` has no `model:`).
- Update "Model and browser independence" (`README.md:158-180`) where needed so the grant story
  names both Claude `tools:` and OpenCode `permissions`; do not contradict br-DS-4-01's renamed
  anchors.

### 2. `opencode/README.md` (create — sole owner; see overlap note)

Short package docs matching sibling OpenCode bundles
(`agentic-ai-artifacts/opencode/README.md` shape):

- package layout (`opencode/package.json`, `opencode/index.js`,
  `opencode/skills/find-best-deal/SKILL.md`, `opencode/agents/deal-scout.md`, and `test/opencode.test.js`);
- install (`{ "package": "<repo>/opencode" }`), `/reload`, skill/agent usage, Chrome DevTools MCP
  config, `codemode: false` note if needed, test command;
- what is native (dynamic plugin registration + scoped guard hooks) vs static fallback (copy the
  skill/agent files; **no guard hooks**, only the deny-all `permissions` grant);
- repeat the static-fallback no-guard-hooks caveat and model independence.

### 3. `docs/SECURITY.md` (modify)

- Add an OpenCode section describing the hook mapping:
  - `ctx.tool.hook("execute.before")` → `evaluatePre`; `ctx.tool.hook("execute.after")` →
    `evaluatePost`;
  - scope by session agent resolved with `ctx.session.get({ sessionID })`, enforced only when
    agent is flat `deal-scout`; other agents untouched; session lookup failure is treated as
    unknown (fail-open residual);
  - OpenCode prefix naming `<server>_<tool>` (e.g. `chrome-devtools_list_pages`) and registry
    `opencode_prefixes`;
  - registry env seams `DEAL_SCOUT_SITES_DIR` / `DEAL_SCOUT_BROWSERS_DIR` are read per hook
    callback after the scope gate.
- Update the security model title/wording for `agentic-deal-scout` and both harnesses if not
  already fully covered by br-DS-4-01.
- Add residual **R13** in R1–R12 style after R12:
  - **Mitigation**: scope gate before registry load; any error in the scoped path propagates/fails
    closed; static fallback relies on the agent's deny-all permissions grant; the manual checklist
    covers a live OpenCode run.
  - **Residual**: session lookup failures / missing `ctx.session.get` fail open (untouched), and
    live OpenCode V2 behavior — real `plugin.setup` loading, Code Mode/direct MCP exposure,
    foreground `background: false` subagent report delivery, `execute.before/after` error
    propagation and browser MCP calls — is **unverified** by automated tests; a broken/missing
    session lookup or unverified runtime is an explicit residual.
- Add an **OpenCode manual checklist** section (or extend "Manual end-to-end checklist" with an
  OpenCode subsection) covering, with the user's explicit go-ahead:
  1. install via `{ "package": "<repo>/opencode" }`, `/reload`, confirm skill and flat `deal-scout`
     subagent load and the agent's `permissions` deny-all/allow list is active;
  2. configure Chrome DevTools MCP, confirm direct MCP tool exposure / Code Mode behavior;
  3. run the skill; confirm the foreground `subagent` with `background: false` returns its report
     before scoring;
  4. confirm `execute.before` blocks a denied tool/URL for `deal-scout` and leaves another
     session/agent untouched;
  5. confirm `execute.after` discards an off-allowlist landing result;
  6. confirm static-fallback install has no guard hooks (only permissions) and record any
     unverified live behavior as residual R13.
- Keep every added/changed claim paired with its residual; do not present the OpenCode hook as
  live-verified when only stubbed tests exist.

### 4. `CLAUDE.md` (modify — Layout only; rename split)

br-DS-4-01 owns title/description rename. This bead updates the **Layout** list (`:100-109`) to
mention the `opencode/` package files (`opencode/package.json`, `opencode/index.js`,
`opencode/skills/find-best-deal/SKILL.md`, `opencode/agents/deal-scout.md`, `opencode/README.md`)
and `test/opencode.test.js`, plus the OpenCode browser registry field if the list describes
`browsers/`. Keep the repo's zero-dependency/test conventions intact.

> **Overlap resolutions (report in summary).** §7 lists `opencode/README.md` under both bead 03 and
> bead 05 — it is owned solely here. Shared docs (`README.md`, `docs/SECURITY.md`, `CLAUDE.md`) are
> also modified by br-DS-4-01 for the rename; this bead makes only the additive OpenCode changes
> described above and must not revert/rewrite the rename. `docs/context/*` is out of scope
> (Phase 5.6).

## Rationale

The OpenCode surface is new and partially unverified: users must know how to install it, how static
fallback differs from the native plugin (no guard hooks), how to swap browsers through the static
permissions block and `opencode_prefixes`, and which residual risks remain (R13). Context docs are
deliberately deferred to Phase 5.6 because their canonical counts/names are measured after the code
lands.

## Outcome Definition

- `README.md` has a discoverable OpenCode install/usage/limits section, documents
  `${DEAL_SCOUT_ROOT}` alongside `${CLAUDE_PLUGIN_ROOT}`, documents required `opencode_prefixes` in
  the browser schema, and updates "Swapping the browser" for both `permissions` and `tools:`.
- `opencode/README.md` exists with package layout, install, native vs fallback distinction, and the
  no-guard-hooks static-fallback caveat.
- `docs/SECURITY.md` describes the OpenCode pre/post hook mapping, session-agent scope, OpenCode
  prefix naming, the OpenCode manual checklist, and has a new **R13** row with mitigation and
  residual.
- `CLAUDE.md` Layout mentions the `opencode/` files and `test/opencode.test.js`.
- `npm test` exits **0** and the metadata/version assertions from br-DS-4-04 remain green;
  `node scripts/guard.js selftest` exits **0** and prints exactly `selftest OK: 60 cases`.
- **Manual / recorded**: read-through confirming every added/changed security claim has both
  mitigation and residual, static-fallback no-guard-hooks caveat appears in both READMEs, and R13
  explicitly states live OpenCode behavior/session lookup are unverified. Record in Review Notes.
- **Manual / recorded (only with user's explicit go-ahead)**: live OpenCode manual checklist is
  recorded if executed; if not executed, state it remains pending/user-gated.

## Test Specifications

- **No automated prose-string tests** — documentation changes; do not add tests that merely grep
  the README/SECURITY prose.
- `npm test` (all existing + OpenCode tests from br-DS-4-04) must exit **0**; this confirms the
  metadata pin and static files still match the documented values.
- `node scripts/guard.js selftest` exits 0 with exact `selftest OK: 60 cases`.
- **Manual / recorded**: read-through checklist above → Review Notes. Verify no `docs/context/*`
  edits (`git diff --name-only -- docs/context` is empty).
- **Not covered / not claimed**: live OpenCode V2 runtime behavior is documented as residual R13 and
  only verified by the manual checklist when the user explicitly authorizes it (plan §5.3).

## Files to Touch

- `README.md` (modify — OpenCode install/usage section, `${DEAL_SCOUT_ROOT}` placeholder bullet,
  browser schema `opencode_prefixes` bullet, "Swapping the browser" extension, dual-harness grant
  wording; preserve br-DS-4-01 rename)
- `opencode/README.md` (create — package layout/install/native-vs-fallback caveat)
- `docs/SECURITY.md` (modify — OpenCode hook mapping/scope/prefix naming, R13 residual, OpenCode
  manual checklist; preserve br-DS-4-01 rename)
- `CLAUDE.md` (modify — Layout entries for `opencode/` and `test/opencode.test.js` only)

## Review Notes

- README now has a dedicated **OpenCode** section (native package install, `/reload`, skill/subagent
  usage + foreground flow, Chrome DevTools MCP `codemode: false` config, tests, static-fallback
  no-guard-hooks caveat), documents `${DEAL_SCOUT_ROOT}` beside `${CLAUDE_PLUGIN_ROOT}`, documents
  required `opencode_prefixes` in the browser schema, updates model/browser independence and
  "Swapping the browser" for both `tools:` and OpenCode `permissions`, and updates the Design summary.
- Created `opencode/README.md` (layout, install, native vs static fallback, model independence, tests,
  unverified R13 caveat).
- `docs/SECURITY.md` gained an OpenCode hook-surface section (pre/post mapping, session-agent scope,
  `<server>_<tool>` / `opencode_prefixes`, scoped per-callback env seams, static-fallback caveat),
  R13 mitigation/residual (including session-lookup fail-open and live unverified behavior), updated
  R11 note, and the OpenCode manual checklist.
- `CLAUDE.md` Layout lists `opencode/` files, `test/opencode.test.js`, and `browsers/*.json`
  Claude+OpenCode prefixes.
- Read-through confirmed every added/changed OpenCode security claim has mitigation + residual,
  static-fallback no-guard-hooks caveat appears in both READMEs, and R13 states live runtime/session
  lookup are unverified. `git diff --name-only -- docs/context` is empty (Phase 5.6 refresh pending).
- Verified: `npm test` → 199/199 pass (metadata pin green); `node scripts/guard.js selftest` → exit 0,
  `selftest OK: 60 cases`.
- Live OpenCode manual checklist remains pending user's explicit go-ahead; not claimed as executed.
