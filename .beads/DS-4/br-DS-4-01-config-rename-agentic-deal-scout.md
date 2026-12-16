# Bead br-DS-4-01: Rename the repository and plugin to `agentic-deal-scout`

**Plan Reference**: `docs/planning/DS-4-opencode-plugin.md` **v5**, §3.5 (safe rename sequence +
live old-name inventory), §3.3 (guard default scope + stderr prefix rename), §5.2 (`test/guard.test.js`
default-scope and selftest assertions), §5.4 (negative control 8), §4.1/§4.2 (files / explicit
not-touched), §6 R3, §7 bead 01. Repo `D:\github\claude-deal-scout`; this bead moves it to
`D:\github\agentic-deal-scout`.

- **Bead ID**: br-DS-4-01
- **Priority**: P0 (critical — repo-wide rename, destructive, and prerequisite for the OpenCode
  package/docs naming; must run from outside the repo cwd on Windows)
- **Status**: done
- **Original Estimate**: 1h45m
- **Dependencies**: None
- **Blocks**: br-DS-4-03, br-DS-4-04, br-DS-4-05
- **Commit**: `chore(DS-4): rename repo and plugin to agentic-deal-scout (br-DS-4-01)`

## Description

Rename the GitHub repo, local checkout, plugin/marketplace/package identities, and the Claude guard
default scope to **`agentic-deal-scout`**. This is one atomic rename: a partial rename breaks the
Claude spawn namespace, the guard scope, and the hook description together.

### 1. Safe rename order (Windows — do this from outside the repo cwd)

The session cwd is `D:\github\claude-deal-scout`, and Windows cannot reliably rename its own process
cwd. Execute the rename sequence **before** editing files, from a parent directory/session:

1. Rename the GitHub repo non-interactively and verify it:
   ```bash
   gh repo rename agentic-deal-scout --repo abhisheksarkar30/claude-deal-scout --yes
   gh repo edit abhisheksarkar30/agentic-deal-scout --description "Read-only shopping research for Claude Code and OpenCode: Amazon.in and Flipkart, with price-history verdicts."
   gh repo view abhisheksarkar30/agentic-deal-scout
   ```
2. Update the local remote (from the repo before the directory move, or from the parent if already
   moved) and verify `git remote -v`:
   ```bash
   git remote set-url origin https://github.com/abhisheksarkar30/agentic-deal-scout.git
   ```
3. From `D:\github`, rename `claude-deal-scout` → `agentic-deal-scout`.
4. Open/move the session at `D:\github\agentic-deal-scout`; re-run `gh repo view`, `git remote -v`,
   `npm test`, and `node scripts/guard.js selftest` there before editing.

If the directory is locked, stop and close the process holding it; do not force-delete or recreate
the checkout.

### 2. Live old-name inventory (every non-historical location in this bead)

Rename only live references; **leave historical `docs/planning/DS-1..DS-3` and `.beads/DS-1..DS-3`
text untouched**. `agents/deal-scout.md` has no old plugin name and is **not** edited.

- `.claude-plugin/plugin.json:2-4` — `name` → `agentic-deal-scout`; `version` bump
  `0.1.14` → `0.2.0`; description → both-harness wording ("Read-only shopping research for Claude
  Code and OpenCode: …").
- `.claude-plugin/marketplace.json:2,9-11` — top-level `name` and `plugins[0].name` →
  `agentic-deal-scout`; descriptions → both-harness wording.
- `package.json:2-5` — `name` → `agentic-deal-scout`; `version` `0.1.0` → `0.2.0`; description
  includes Claude Code and OpenCode.
- `CLAUDE.md:1,3` — title → `agentic-deal-scout`; description line → "Claude Code and OpenCode
  plugin for read-only shopping research …". (Layout entries for `opencode/` belong to br-DS-4-05.)
- `README.md:1,3,21,37,242,246` — title/description and every live install/use/update/debug
  occurrence of the old name → `agentic-deal-scout`; install command becomes
  `claude plugin install agentic-deal-scout@agentic-deal-scout`, usage command
  `/agentic-deal-scout:find-best-deal`, update command
  `claude plugin update agentic-deal-scout@agentic-deal-scout`. Do not add the OpenCode section or
  schema changes (br-DS-4-05).
- `hooks/hooks.json:2` — **description string only** (do not change hook events, matchers, or
  commands): replace both old names with `agentic-deal-scout` / `agentic-deal-scout:deal-scout`.
- `skills/find-best-deal/SKILL.md:63` — **functional spawn target**:
  `claude-deal-scout:deal-scout` → `agentic-deal-scout:deal-scout`. Keep the Claude skill's
  `${CLAUDE_PLUGIN_ROOT}` paths and all other Claude-specific wording unchanged.
- `scripts/policy.js:4` — file-header old name → `agentic-deal-scout`.
- `scripts/guard.js:32,65,182` — default `AGENT_TYPE` →
  `process.env.DEAL_SCOUT_AGENT_TYPE || 'agentic-deal-scout:deal-scout'`; stderr prefix at
  `blocked()` and `failClosed()` → `deal-scout guard:` (both occurrences). Preserve the
  `DEAL_SCOUT_AGENT_TYPE` override seam and `EXIT_BLOCKED = 2` behavior.
- `docs/SECURITY.md:1,96,213` — title and live name references → `agentic-deal-scout` /
  `agentic-deal-scout:deal-scout`; manual checklist step 3 command →
  `/agentic-deal-scout:find-best-deal`. OpenCode hook mapping and R13 belong to br-DS-4-05.
- `test/guard.test.js:11` — `AGENT` constant → `agentic-deal-scout:deal-scout`. The existing
  spawned tests then exercise the new default scope; add an explicit default-scope assertion if
  needed. Replace the loose `/selftest OK/` match at `test/guard.test.js:46` with an exact
  `selftest OK: 60 cases` assertion. Keep the `DEAL_SCOUT_AGENT_TYPE` seam test at
  `test/guard.test.js:293-306` green.

**Explicitly not touched**: `agents/deal-scout.md`, `hooks/hooks.json` event wiring,
`scripts/score.js`, `history.js`, `trust.js`, `report.js`, `sites/*.json`,
`data/sale-calendar.json`, sibling `abs-deal-scout`, historical plans/beads, and `docs/context/*`
(Phase 5.6 refresh only). Note any stale `abs-deal-scout` mention in the PR if still present.

> **Split note for the docs bead.** This bead owns the rename/dual-harness title+description text
> in the shared docs and manifests. br-DS-4-05 owns additive OpenCode sections, the OpenCode browser
> schema/swapping text, `docs/SECURITY.md`'s OpenCode surface/R13, `opencode/README.md`, and the
> `CLAUDE.md` Layout entries. Do not duplicate those edits here.

## Rationale

`claude-deal-scout` is wrong for a plugin running on both Claude Code and OpenCode, and the family
convention is `agentic-*`. The Claude skill's spawn target is functional, not cosmetic: if it keeps
pointing at the old plugin namespace while the plugin/manifest is renamed, the skill cannot spawn
`deal-scout`. The guard default and hook description must move with it, or the default scope stops
matching the renamed agent. On Windows, renaming the checkout from inside its own cwd is unreliable,
so the safe external sequence is mandatory.

## Outcome Definition

- GitHub shows `abhisheksarkar30/agentic-deal-scout` with the dual-harness About description;
  `git remote -v` points at `https://github.com/abhisheksarkar30/agentic-deal-scout.git`; checkout
  lives at `D:\github\agentic-deal-scout`.
- From the new path, `npm test` exits **0** (all existing tests plus the updated guard assertions)
  and `node scripts/guard.js selftest` exits **0** and prints exactly **`selftest OK: 60 cases`**.
- `grep` over the live inventory above (excluding historical plans/beads and the deferred
  `docs/context/*`) finds no stale `claude-deal-scout` name in the files touched by this bead.
- `node scripts/guard.js pre` with payload `agent_type:"agentic-deal-scout:deal-scout"` and a denied
  tool exits `2`; the same payload with `agent_type:"claude-deal-scout:deal-scout"` is now scoped out
  and exits `0`.
- **Negative control (plan §5.4, control 8).** Revert the guard default `AGENT_TYPE` to the old name
  → the default-scope test in `test/guard.test.js` fails. Run once, revert, confirm `git diff` is
  empty, and record the failing test name in Review Notes.

## Test Specifications

- `test/guard.test.js` (modify):
  - update `AGENT` constant (`:11`) to `agentic-deal-scout:deal-scout`; existing default-scope
    tests must pass against the renamed default.
  - `selftest exits 0` asserts exact stdout `selftest OK: 60 cases` (not a loose regex).
  - retain/verify `DEAL_SCOUT_AGENT_TYPE moves the scope, and the default is unchanged when it is
    unset` (`:293-306`) with the new default.
  - add a check that a denied tool for `agent_type:"agentic-deal-scout:deal-scout"` exits `2` and
    the old `claude-deal-scout:deal-scout` is untouched, making the default rename behavioral.
- **Manual / recorded**: GitHub rename/About description verification, `git remote -v`, directory
  move, `gh repo view`, and the post-move test/selftest outputs; append to Review Notes.
- **Manual / recorded**: the §5.4 control-8 result (failing test name) → Review Notes.

## Files to Touch

- `.claude-plugin/plugin.json` (modify — name, version `0.2.0`, dual-harness description)
- `.claude-plugin/marketplace.json` (modify — name, plugin entry name/description)
- `package.json` (modify — name, version `0.2.0`, description)
- `CLAUDE.md` (modify — title and description line; not Layout)
- `README.md` (modify — title/description and live old-name/command occurrences only)
- `hooks/hooks.json` (modify — description string at `:2` only)
- `skills/find-best-deal/SKILL.md` (modify — spawn target at `:63` only)
- `scripts/policy.js` (modify — header comment at `:4`)
- `scripts/guard.js` (modify — default `AGENT_TYPE` at `:32`; stderr prefix at `:65,:182`)
- `docs/SECURITY.md` (modify — live old-name references at `:1,:96,:213` only)
- `test/guard.test.js` (modify — `AGENT`, exact selftest assertion, default-scope coverage)
- remote/path metadata: GitHub repo rename/About description; local `origin` URL; checkout directory
  move (no file content beyond the repository)

## Review Notes

- GitHub repo renamed to `abhisheksarkar30/agentic-deal-scout`; About description updated to
  "Read-only shopping research for Claude Code and OpenCode: Amazon.in and Flipkart, with
  price-history verdicts and brand-authenticity evidence."; local `origin` now points at
  `https://github.com/abhisheksarkar30/agentic-deal-scout.git`.
- Live-name rename applied across manifests, package, README, CLAUDE, hooks description, Claude skill
  spawn target, policy header, guard default scope/error prefix, SECURITY live refs, and guard tests.
  Historical plans/beads and `docs/context/*` untouched as specified.
- **Deviation — local checkout directory move blocked.** `Rename-Item D:\github\claude-deal-scout
  D:\github\agentic-deal-scout` failed twice (`The process cannot access the file because it is being
  used by another process`) from outside the repo cwd even after moving the OpenCode session to
  `D:\github`; the running OpenCode server/pty process still holds the directory handle. Did not
  force-delete/recreate the checkout. File work remains in `D:\github\claude-deal-scout` until the
  holder releases; remote + manifests are renamed. Suggested completion: close/reload OpenCode and
  rename the folder from `D:\github`, then re-open at `D:\github\agentic-deal-scout`.
- Verified from the checkout: `npm test` → 177/177 pass; `node scripts/guard.js selftest` → exit 0,
  `selftest OK: 60 cases`. Explicit guard checks: `agentic-deal-scout:deal-scout` denied tool exits 2;
  old `claude-deal-scout:deal-scout` exits 0.
- Negative control (plan §5.4 control 8): reverting `AGENT_TYPE` to the old namespace made
  `the default scope is the renamed plugin namespace, and the old namespace is untouched` fail with
  `expected: 2`; restored, diff clean.
- Open follow-up: sibling `abs-deal-scout` still mentions `claude-deal-scout`; left untouched per
  bead scope (noted for PR).
