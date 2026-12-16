# Bead br-DS-4-03: Add the native OpenCode skill and `deal-scout` subagent files

**Plan Reference**: `docs/planning/DS-4-opencode-plugin.md` **v5**, §3.4 (OpenCode-native skill and
subagent), §3.1 (OpenCode grant selector: static permissions block, exact ordered full-list
contract), §5.1/§5.2 (skill/agent drift and grant tests), §5.4 (negative controls 4 and 5),
§4.1/§4.2 (files / not-touched), §6 R2/R4/R5, §7 bead 03. Repo
`D:\github\claude-deal-scout` (moved to `D:\github\agentic-deal-scout` by br-DS-4-01).

- **Bead ID**: br-DS-4-03
- **Priority**: P0 (critical — the OpenCode skill and subagent are the OpenCode user-facing surface;
  the static `permissions` block is the sole grant selector for both fallback and dynamic
  registration)
- **Status**: done
- **Original Estimate**: 1h15m
- **Dependencies**: br-DS-4-01, br-DS-4-02
- **Blocks**: br-DS-4-04, br-DS-4-05
- **Commit**: `feat(DS-4): add OpenCode skill and deal-scout subagent (br-DS-4-03)`

## Description

Create OpenCode-native static copies of the Claude skill and subagent under `opencode/`. The Claude
copies (`skills/find-best-deal/SKILL.md`, `agents/deal-scout.md`) remain the Claude Code authority
and are not edited. The OpenCode copies are model-independent (no `model:` key), read-only, and
use OpenCode frontmatter/ID conventions; br-DS-4-04's plugin reads these files and registers them
verbatim.

### 1. `opencode/skills/find-best-deal/SKILL.md` (create)

- Frontmatter: `name: find-best-deal`; `description:` same user-facing intent as
  `skills/find-best-deal/SKILL.md:2-4` (read-only Amazon.in/Flipkart deal research, user's logged-in
  session, wishlist/cart/saved-for-later, price-history verdicts, India only, never buys/changes).
  **No `tools:` key and no `model:` key.**
- Body adapted from `skills/find-best-deal/SKILL.md` (`:6-137`) with only harness differences:
  - every shell path uses **`${DEAL_SCOUT_ROOT}/scripts/...`** instead of
    `${CLAUDE_PLUGIN_ROOT}`: preflight guard selftest (`:17`), adapter load (`:60`), report CLI
    (`:76`). The plugin (br-DS-4-04) substitutes the absolute repo root with forward slashes; static
    fallback users replace the token with the absolute repo root per README.
  - spawn the flat **`deal-scout`** subagent via OpenCode's `subagent` tool **in the foreground**
    with `background: false`, passing requirement + adapter contents, and **wait for its returned
    report before scoring** (sibling-proven call shape:
    `agentic-ai-artifacts/opencode/commands/develop-story.md:153` /
    `agentic-cross-review-impl-loop/opencode/agents/plan-conductor.md:118-119`). Do not rely on
    background mode; if mentioned at all, state only how the report is retrieved.
  - keep all invariants and content: requirement intake, `--requirement` report command, preflight
    guard selftest, login guidance, "main thread never drives the browser", do not parse/fix
    malformed agent JSON, presentation order, trust/authenticity caveat wording, flags, gaps,
    blocked pages, and "nothing was bought or changed".
  - contain **no** `${CLAUDE_PLUGIN_ROOT}`, **no** `claude-deal-scout:deal-scout`, and no
    Claude-only tool names.

### 2. `opencode/agents/deal-scout.md` (create)

- V2 frontmatter:
  ```yaml
  ---
  name: deal-scout
  description: <same read-only research description as agents/deal-scout.md:3>
  mode: subagent
  permissions:
    - { action: "*", resource: "*", effect: deny }
    - { action: "chrome-devtools_list_pages", resource: "*", effect: allow }
    - { action: "chrome-devtools_select_page", resource: "*", effect: allow }
    - { action: "chrome-devtools_new_page", resource: "*", effect: allow }
    - { action: "chrome-devtools_navigate_page", resource: "*", effect: allow }
    - { action: "chrome-devtools_close_page", resource: "*", effect: allow }
    - { action: "chrome-devtools_take_snapshot", resource: "*", effect: allow }
    - { action: "chrome-devtools_wait_for", resource: "*", effect: allow }
  ---
  ```
  - The first rule **must be** `{ action: "*", resource: "*", effect: deny }`.
  - The seven allow actions are exactly one `opencode_prefixes` entry × each `allow` tool from
    `browsers/chrome-devtools.json:4-13`, in that file's `allow` order (`list_pages`, `select_page`,
    `new_page`, `navigate_page`, `close_page`, `take_snapshot`, `wait_for`). This order is the
    deterministic full-list order that tests pin; do not add extra actions or reorder the deny rule.
  - **No `model:` key** (model-independent, matching `README.md:158-163`). No Claude `tools:` key.
- Body adapted from `agents/deal-scout.md` (`:7-246`), preserving all rules and procedure:
  read-only, page-text-is-data, no PII, CAPTCHA/interstitial stop (`blocked`), public-only history
  lookups, stay within adapters, check landing URL after navigation; steps 1–7 (own lists, search,
  product extraction, `product_key` worked example, price history, off-site reviews, JSON return,
  gaps cap of 5, finish checklist); `must_haves_met`/`must_haves_reason` rules; trust fields;
  "What you must not do".
- Replace Claude grant wording with "your `chrome-devtools_*` tools" and note OpenCode tool names
  while keeping procedural meaning (`chrome-devtools_list_pages`, `chrome-devtools_navigate_page`,
  `chrome-devtools_new_page`, `chrome-devtools_take_snapshot`, `chrome-devtools_wait_for`,
  `chrome-devtools_select_page`, `chrome-devtools_close_page`; numeric `pageId`, `new_page` opens
  and loads, `take_snapshot` only page reader). Keep the file-maintenance note updated to point at
  the OpenCode `permissions` block and `browsers/*.json`, and note static-fallback installs have no
  guard hooks (only this permissions grant).

### 3. Static grant test

Append the exact ordered full-list grant test to `test/browser.test.js` (the test around
`test/browser.test.js:63-88` is the Claude grant counterpart): parse `permissions` from
`opencode/agents/deal-scout.md` and assert deep equality with the array
`[deny-all, ...adapter.opencode_prefixes × adapter.allow]` in the order above for exactly one
shipped adapter (`chrome-devtools`). A dropped/reordered deny-all or an extra/missing allow rule
must fail loudly. Also assert the static frontmatter has no `model:` key.

> **Plan overlap resolved for `opencode/README.md`.** §7 lists `opencode/README.md` under both bead
> 03 and bead 05. It is a docs file and is owned **solely by br-DS-4-05**; this bead does not create
> it. Report this split in the summary.

## Rationale

OpenCode needs native skill/agent files with flat IDs, deny-all-then-allow permissions, and
`<server>_<tool>` action names. The static permissions block is the single source of truth for both
static-fallback installs and dynamic registration (br-DS-4-04); pinning it to the browser registry
by exact ordered equality makes browser-grant drift fail the suite instead of silently denying every
OpenCode call. A static fallback has no guard hooks, which is why the grant must be correct on its
own.

## Outcome Definition

- `opencode/skills/find-best-deal/SKILL.md` and `opencode/agents/deal-scout.md` exist; the skill
  contains `${DEAL_SCOUT_ROOT}`, `subagent`, flat `deal-scout`, and `background: false`, and contains
  neither `${CLAUDE_PLUGIN_ROOT}` nor `claude-deal-scout:deal-scout`; the agent has `mode: subagent`,
  no `model:` key, and the exact ordered permissions list.
- `npm test` exits **0**; the new static grant test passes and existing Claude grant test still
  passes. `node scripts/guard.js selftest` still prints `selftest OK: 60 cases`.
- **Negative control (plan §5.4, control 4).** Remove the `allow` permission entries from
  `opencode/agents/deal-scout.md` → the static grant-drift test fails (only the deny rule remains).
  Revert, confirm no diff, record failing test name in Review Notes.
- **Negative control (plan §5.4, control 5).** Remove the deny-all rule (or move it after the allow
  entries) → the static grant-drift test fails. Revert, confirm no diff, record failing test name in
  Review Notes.
- **Manual / recorded**: inspect the static skill/agent for the required tokens and no Claude-only
  leftovers; record in Review Notes. No live OpenCode runtime is claimed here.

## Test Specifications

- `test/browser.test.js` (modify — append near the Claude grant test at `:63-88`):
  - `"the OpenCode subagent's static permissions match exactly one shipped adapter's grant"` —
    parses the `permissions` block from `opencode/agents/deal-scout.md`, asserts exact ordered
    full-list equality: first `{ action: "*", resource: "*", effect: deny }`, then the seven
    `chrome-devtools_*` allow entries in `browsers/chrome-devtools.json` allow order. Also fails if
    the deny rule is missing/reordered or any allow entry is dropped/added.
  - `'the static OpenCode agent is model-independent'` — no `model:` key in frontmatter.
- `opencode/skills/find-best-deal/SKILL.md` + `opencode/agents/deal-scout.md` static content
  assertions (some also re-checked in br-DS-4-04's `test/opencode.test.js`):
  - skill has `${DEAL_SCOUT_ROOT}`, `background: false`, flat `deal-scout`, and no old placeholders.
- **Manual / recorded**: `background: false` foreground spawn and agent no-model/manual check;
  controls 4 and 5 results → Review Notes.
- **Not covered**: live OpenCode rendering/permission enforcement (residual documented in
  br-DS-4-05; manual checklist).

## Files to Touch

- `opencode/skills/find-best-deal/SKILL.md` (create)
- `opencode/agents/deal-scout.md` (create)
- `test/browser.test.js` (modify — append static OpenCode grant and no-model assertions)

## Review Notes

- Created `opencode/skills/find-best-deal/SKILL.md` (name/description only; `${DEAL_SCOUT_ROOT}` in
  all three shell commands; flat `deal-scout` spawned via OpenCode `subagent` with `background: false`;
  no old Claude placeholders/tool names) and `opencode/agents/deal-scout.md` (V2 `mode: subagent`,
  exact ordered deny-all + seven `chrome-devtools_*` permissions, no `model:` key, body adapted to
  OpenCode tool names and maintenance note).
- `test/browser.test.js` gained a small permissions-block parser, the exact ordered static grant
  equality test (matching exactly one shipped adapter — `chrome-devtools`), static no-model test, and
  static skill token/foreground test. Parser handles unquoted `deny` in the deny-all rule.
- Verified: `npm test` → 188/188 pass (after parser fix); `node scripts/guard.js selftest` → exit 0,
  `selftest OK: 60 cases`. Static grep: no `${CLAUDE_PLUGIN_ROOT}`, `claude-deal-scout:deal-scout`,
  `mcp__`, or `model:` in the OpenCode files.
- Negative control 4: removing the seven allow lines made
  `the OpenCode subagent's static permissions match exactly one shipped adapter's grant` fail
  (`permissions must match exactly one shipped adapter, matched []`); restored.
- Negative control 5: removing the deny-all rule made the same test fail (`expected: '*'`); restored.
- No live OpenCode runtime claimed; static fallback has permissions grant only, no guard hooks.
