# Bead br-DS-4-02: Add `opencode_prefixes` to browser adapters and tool policy

**Plan Reference**: `docs/planning/DS-4-opencode-plugin.md` **v5**, §3.2 (registry + `policy.js`
half of R3), §3.1 (OpenCode grant selector / naming contract), §5.1/§5.2 (policy + browser tests),
§5.4 (negative control 1), §4.1/§4.2 (files / not-touched), §6 R2, §7 bead 02. Repo
`D:\github\claude-deal-scout` (moved to `D:\github\agentic-deal-scout` by br-DS-4-01; this bead is
independent of the rename).

- **Bead ID**: br-DS-4-02
- **Priority**: P0 (critical — OpenCode tool calls arrive as `<server>_<tool>`; without this the
  guard denies or mis-scopes every OpenCode browser call)
- **Status**: done
- **Original Estimate**: 1h
- **Dependencies**: None
- **Blocks**: br-DS-4-03, br-DS-4-04
- **Commit**: `feat(DS-4): add opencode_prefixes to browser registry and policy (br-DS-4-02)`

## Description

Teach the browser registry and `checkTool` about OpenCode's MCP tool naming: OpenCode exposes MCP
tools as `<server>_<tool>` (hyphens survive), e.g. `chrome-devtools_list_pages`, not the Claude
`mcp__<server>__<tool>` form. The registry stays data-driven: adding/removing an OpenCode prefix is
editing one adapter file.

### 1. Browser adapters (`browsers/*.json`)

Add the required `opencode_prefixes` field to both shipped adapters, derived from the same server
names as the existing `prefixes`, stripped of the Claude `mcp__` wrapper and trailing `__`, ending in
one `_`:

- `browsers/chrome-devtools.json` (existing `prefixes` at `:4`):
  ```json
  "opencode_prefixes": ["chrome-devtools_"]
  ```
- `browsers/claude-in-chrome.json` (existing `prefixes` at `:4`):
  ```json
  "opencode_prefixes": ["claude-in-chrome_", "Claude_Browser_"]
  ```

Do not change `allow`, `url_bearing`, or `landing_check`.

### 2. `scripts/policy.js`

- Add `isOpenCodePrefix(v)`: a non-empty string, length **greater than 1**, ending in `_`, and
  containing **no `__`**. It rejects `""`, `"_"`, a string with no trailing `_` (`"x"`),
  Claude-shaped values (`"mcp__x__"`), and embedded double underscores (`"a__b_"`).
- In `validateBrowsers` (`scripts/policy.js:337-393`):
  - destructure and validate `opencode_prefixes` as a required `isUniqueStringList` using
    `isOpenCodePrefix` (`isUniqueStringList` is at `:324-326`). Missing, empty, malformed, or
    duplicate entries fail closed with a message naming `opencode_prefixes`.
  - enforce cross-file uniqueness over the **union of `prefixes` and `opencode_prefixes` in one
    shared map**, naming the file that first claimed the value (same shape as the existing
    `seenPrefixes` invariant at `:367-372`). Keep every existing per-adapter and cross-adapter
    invariant (duplicate prefix, duplicate tool name, id check).
  - copy the field into the returned adapter object (`:381-389`):
    `opencode_prefixes: opencode_prefixes.slice()` beside `prefixes: prefixes.slice()`.
- In `checkTool(tool, browsers)` (`scripts/policy.js:73-90`):
  - strip a matching prefix from `b.prefixes` **or** `b.opencode_prefixes`; a single loop over the
    union of both lists is fine. `chrome-devtools_list_pages` must resolve to bare `list_pages`;
    `chrome-devtools_click` must strip to `click` and then be denied by the allow-set check.
  - keep the existing `if (bare === tool && tool.includes('__'))` unknown-prefix denial and the
    allow-set check. Bare names remain accepted so existing Claude/selftest callers are unchanged;
    an unconfigured `<server>_<tool>` name (for example `some-other-server_list_pages`) is denied
    because it is not in the allow set.

> **Plan ambiguity to record, not paper over.** §3.2/§5.2 asks for a test of a
> “Claude-prefix/OpenCode-prefix collision across adapters”, but the two valid shapes are disjoint:
> every valid Claude prefix ends in `__`, while a valid OpenCode prefix contains no `__`. No string
> can pass both validators, so a cross-kind collision cannot occur with valid inputs. Implement the
> shared union map as specified, test duplicate `opencode_prefixes` within/across adapters and every
> malformed shape (including values that look like Claude prefixes), and note this in Review Notes
> rather than inventing an invalid-input acceptance path. Report it in the bead summary.

### 3. Version scope

Do not edit `.claude-plugin/plugin.json` here: the DS-4 version bump to `0.2.0` is owned by
br-DS-4-01. This bead touches only the browser registry, policy module, and tests.

## Rationale

Without OpenCode prefix stripping, every legitimate OpenCode call (`chrome-devtools_list_pages`) is
denied as not in the read-only allow set, while the old Claude-only prefix loop cannot recognise
OpenCode's `<server>_<tool>` format. Adding explicit `opencode_prefixes` data keeps the registry the
single source of truth and prevents a new browser from accidentally broadening the allowlist. The
union uniqueness map prevents two adapters from claiming the same tool namespace, preserving the
existing “who owns this name?” invariant.

## Outcome Definition

- `node scripts/guard.js selftest` exits **0** and still prints exactly `selftest OK: 60 cases`
  (the in-product matrix is unchanged; OpenCode cases belong in unit tests per plan §6 R2).
- `npm test` exits **0**; existing tests plus new `policy.test.js`/`browser.test.js` cases pass.
- `node -e` / unit call:
  `checkTool('chrome-devtools_list_pages', loadBrowsers('browsers'))` returns
  `{ ok: true, tool: 'list_pages' }`; `checkTool('chrome-devtools_click', ...)` returns
  `ok: false`; `checkTool('some-other-server_list_pages', ...)` returns `ok: false`.
- `loadBrowsers('browsers')` returns `opencode_prefixes` arrays exactly:
  `chrome-devtools` → `['chrome-devtools_']`; `claude-in-chrome` →
  `['claude-in-chrome_', 'Claude_Browser_']`.
- **Negative control (plan §5.4, control 1).** Revert the OpenCode prefix stripping in `checkTool`
  → `test/policy.test.js`'s allowed `chrome-devtools_list_pages` case fails (and, once
  br-DS-4-04 lands, its plugin pre-hook allow case fails too). Run once, revert, confirm no diff
  remains, and record the failing test name(s) in Review Notes.

## Test Specifications

- `test/policy.test.js` (modify — add OpenCode cases beside `checkTool` tests at `:173-209`):
  - `'checkTool strips an OpenCode prefix and returns the bare tool name'` — accepts
    `chrome-devtools_list_pages` → `{ ok: true, tool: 'list_pages' }`; also covers a second
    OpenCode prefix (`claude-in-chrome_navigate` / `Claude_Browser_navigate`) per shipped adapter.
  - `'checkTool denies an OpenCode-prefixed tool outside the allow set'` — `chrome-devtools_click`,
    and a non-allow tool under each OpenCode prefix.
  - `'checkTool denies an unconfigured OpenCode server prefix'` — e.g.
    `some-other-server_list_pages`; bare names and Claude prefixes remain covered by existing tests.
  - `'checkTool strips both Claude and OpenCode prefixes'` — each shipped tool works bare, under
    every `prefixes` entry, and every `opencode_prefixes` entry.
- `test/browser.test.js` (modify):
  - `browserEntry` fixture (`:94-107`) gains ``opencode_prefixes: [`${id}_`]`` so existing synthetic
    fixtures remain valid.
  - shipped-adapter test asserts exact `opencode_prefixes` for both shipped adapters and that each
    list derives from the same server names as `prefixes` (strip `mcp__`/trailing `__`), matching
    §3.2.
  - `validateBrowsers` rejects missing/empty `opencode_prefixes`, each malformed shape (`""`, `"_"`,
    `"x"`, `"mcp__x__"`, `"a__b_"`), duplicate entries within a list, and a duplicate OpenCode prefix
    across adapters (message names both files).
  - `validateBrowsers` returns copied `opencode_prefixes` arrays (mutating the input does not
    mutate the returned adapter).
  - existing duplicate-tool-name and duplicate-Claude-prefix tests still pass; add a duplicate
    OpenCode prefix test across adapters. (See the plan-ambiguity note above re: impossible valid
    cross-kind collision.)
- **Manual / recorded**: the §5.4 control-1 mutation result and the cross-kind collision limitation
  → Review Notes. No OpenCode runtime execution is claimed in this bead.

## Files to Touch

- `browsers/chrome-devtools.json` (modify — add `opencode_prefixes: ["chrome-devtools_"]`)
- `browsers/claude-in-chrome.json` (modify — add
  `opencode_prefixes: ["claude-in-chrome_", "Claude_Browser_"]`)
- `scripts/policy.js` (modify — `isOpenCodePrefix`, `validateBrowsers`, `checkTool`; exported
  functions unchanged in shape)
- `test/policy.test.js` (modify — OpenCode `checkTool` cases)
- `test/browser.test.js` (modify — fixture, shipped prefixes, validation/uniqueness/copy cases)

## Review Notes

- Added `opencode_prefixes` to both shipped browser adapters (`chrome-devtools_`;
  `claude-in-chrome_`, `Claude_Browser_`); `validateBrowsers` validates shape (non-empty, length > 1,
  one trailing `_`, no `__`), per-list uniqueness, and cross-adapter uniqueness via the shared prefix
  map; returned adapters copy the array; `checkTool` strips Claude and OpenCode prefixes from the
  same union loop.
- Cross-kind Claude/OpenCode collision test is not implementable with valid inputs: valid Claude
  prefixes end in `__`, valid OpenCode prefixes forbid `__`; tested malformed shapes including
  Claude-shaped values and duplicate OpenCode prefixes across adapters instead (recorded as the
  resolved plan ambiguity).
- Verified: `npm test` → 185/185 pass; `node scripts/guard.js selftest` → `selftest OK: 60 cases`.
  Direct `checkTool` checks: `chrome-devtools_list_pages` → `{ok:true,tool:'list_pages'}`;
  `chrome-devtools_click` → denied; `some-other-server_list_pages` → denied; loaded
  `opencode_prefixes` match expected arrays.
- Negative control (plan §5.4 control 1): removing OpenCode prefix stripping from `checkTool` made
  `checkTool strips an OpenCode prefix and returns the bare tool name` fail (`expected:
  { ok: true, tool: 'list_pages' }`); restored, diff clean.
- No OpenCode runtime execution claimed; live behavior remains residual R13 / manual checklist.
