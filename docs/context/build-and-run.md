[← INDEX](INDEX.md)

# Build & Run

Two harness entry points, one codebase: the Claude Code plugin and the native OpenCode package
(`opencode/`). **There is no build step** — no bundler, transpiler, or compile phase, and no
dependencies to install. "Build" here means *run the tests*.

### Plugin (`agentic-deal-scout`)

| Task | Command | Source |
|---|---|---|
| Install dependencies | *none — do not run `npm install`* | [CLAUDE.md](../../CLAUDE.md), [package.json](../../package.json) (no `dependencies`) |
| Build | *none* | — |
| Test (all) | `npm test` (= `node --test`, 202 tests across 9 files) | [package.json:9](../../package.json#L9) |
| Test (single file) | `node --test test/history.test.js` | `node:test` CLI |
| Test (single case) | `node --test --test-name-pattern="point-count gate" test/history.test.js` | `node:test` CLI |
| OpenCode plugin tests | `node --test test/opencode.test.js` (also in `npm test`) | [test/opencode.test.js](../../test/opencode.test.js) |
| Guard policy matrix | `node scripts/guard.js selftest` → must print `selftest OK: 60 cases` and exit 0 | [guard.js:293-329](../../scripts/guard.js#L293-L329) |
| Lint / format / type-check | *none configured* | see [conventions.md](conventions.md#formatting--lint) |
| Run the feature | Claude: install the plugin (below), then `/agentic-deal-scout:find-best-deal`; OpenCode: add `{ "package": "<repo>/opencode" }` to `opencode.json(c)`, `/reload`, then use the `find-best-deal` skill | [skills/find-best-deal/SKILL.md](../../skills/find-best-deal/SKILL.md), [opencode/skills/find-best-deal/SKILL.md](../../opencode/skills/find-best-deal/SKILL.md) |
| Deploy | *none — the "deploy" is installing the plugin into Claude Code or OpenCode* | — |
| Generate a report offline | see "Report CLI" below | [report.js:77-97](../../scripts/report.js#L77-L97) |

### Install / reload the plugin

Claude Code:

```bash
# from the repo root
claude plugin marketplace add ./
claude plugin install agentic-deal-scout@agentic-deal-scout
```

Then restart Claude Code or run `/reload-plugins` **so the hooks load**. Installing edits the
user's Claude Code configuration, so it is always done deliberately, never automatically.

OpenCode V2: add the package directory to `opencode.json(c)`
(`"plugins": [{ "package": "<absolute path to this repo>/opencode" }]`) and run `/reload` (config
edits are watched too). The plugin registers the `find-best-deal` skill, the flat `deal-scout`
subagent, and the scoped `execute.before` / `execute.after` hooks. See
[opencode/README.md](../../opencode/README.md); `test/opencode.test.js` covers it with a stubbed
context, and live OpenCode runtime behavior remains unverified (residual R13 in
[docs/SECURITY.md](../../docs/SECURITY.md)).

Claude Code cache note, measured: after any change to this repo, bump `version` in
[.claude-plugin/plugin.json](../../.claude-plugin/plugin.json), then run
`claude plugin update agentic-deal-scout@agentic-deal-scout`. For a `directory`-source marketplace
the Claude Code harness reads hooks and skills from the **checkout**, not the cache (measured on
Claude Code 2.1.287 — see README's "Swapping the browser" note), so a local hook edit is live before
any `plugin update`; the version bump still keeps the cache copy honest for other installs.

### Report CLI (offline, no browser needed)

```bash
node scripts/report.js --requirement '{"budget":50000,"eligible_conditions":["hdfc-credit-card"],"deadline":"2026-11-30","pin_code":"700059"}' < agent-output.json
```

- stdin: the agent's JSON (`candidates`, `gaps`, `blocked`). Malformed input → exit 2 on stderr,
  no partial report.
- `--requirement <json>` is optional **but silently load-bearing**: without it the budget gate,
  the `over_budget` flag, conditional offers and both deadline-dependent verdict branches never
  fire. Omit the flag only when the user supplied none of budget/eligible_conditions/deadline.
- stdout: the merged report JSON — candidates ranked by `score.js`, each carrying `price_history`
  (`history.js`) and `trust_assessment` (`trust.js`). Exit 0 on success, 2 on any error.
- The skill commands use `${CLAUDE_PLUGIN_ROOT}` on Claude Code and `${DEAL_SCOUT_ROOT}` on OpenCode
  (substituted by `opencode/index.js` at skill registration; static-fallback users replace it by hand).

### Guard CLI

```bash
node scripts/guard.js pre       # reads a hook payload on stdin; exit 0 allow, 2 block
node scripts/guard.js post      # reads a hook payload; prints {"decision":"block",…} to block
node scripts/guard.js selftest  # 60-case matrix
```

`pre`/`post` exit 0 and do nothing when `agent_type` is anything but
`agentic-deal-scout:deal-scout` — that is what keeps every other agent's MCP use untouched. The
OpenCode plugin scopes to the flat session agent `deal-scout` instead and throws on a block; both
paths call the same `evaluatePre` / `evaluatePost` decisions. A hand-made Claude payload is easy:

```bash
# the Claude in Chrome tool name
echo '{"agent_type":"agentic-deal-scout:deal-scout","tool_name":"navigate","tool_input":{"url":"https://www.amazon.in/dp/B0XXXXXXXX"}}' | node scripts/guard.js pre
# the chrome-devtools equivalent — same decision, different adapter
echo '{"agent_type":"agentic-deal-scout:deal-scout","tool_name":"mcp__chrome-devtools__navigate_page","tool_input":{"pageId":1,"url":"https://www.amazon.in/dp/B0XXXXXXXX"}}' | node scripts/guard.js pre
# OpenCode form of the tool name (also accepted by checkTool/selftest-style unit tests)
node -e "const {checkTool,loadBrowsers}=require('./scripts/policy');console.log(checkTool('chrome-devtools_list_pages',loadBrowsers('browsers')))"
```

## Environment variables / secrets

Names only — no values exist in the repo. There are no secrets, no tokens, no API keys: the plugin
has no credentials of any kind, by design.

| Name | Purpose | Required in |
|---|---|---|
| `CLAUDE_PLUGIN_ROOT` | absolute path to the installed plugin, used in the Claude skill's shell commands and in `hooks/hooks.json` command strings | Claude Code sets it for plugin hooks and skills |
| `DEAL_SCOUT_ROOT` | placeholder in `opencode/skills/find-best-deal/SKILL.md`, substituted by `opencode/index.js` with the absolute repo root using forward slashes; static fallback users replace it by hand | OpenCode skill ([opencode/skills/find-best-deal/SKILL.md](../../opencode/skills/find-best-deal/SKILL.md)) |
| `DEAL_SCOUT_SITES_DIR` | overrides the site-adapter directory (`sites/`) | **test seam only** ([guard.js:57](../../scripts/guard.js#L57)); read per OpenCode hook callback too |
| `DEAL_SCOUT_BROWSERS_DIR` | overrides the browser-registry directory (`browsers/`) | **test seam only** ([guard.js:60](../../scripts/guard.js#L60)); read per OpenCode hook callback too |
| `DEAL_SCOUT_AGENT_TYPE` | overrides the Claude `agent_type` the guard scopes to (default `agentic-deal-scout:deal-scout`) | portability seam, not a knob ([guard.js:32](../../scripts/guard.js#L32)) |

## Local dev setup

1. `node --version` — any recent version. No install step.
2. `npm test` - 202 tests, 0 failures (includes `test/opencode.test.js` and its stubbed OpenCode
   context).
3. `node scripts/guard.js selftest` — must exit 0 and print exactly `selftest OK: 60 cases`. This is
   also the check the skill runs at preflight, and it doubles as proof that `node` is on `PATH`.
4. To exercise the real feature you need the browser the subagent's grant names, and you must log in
   to Amazon.in / Flipkart yourself in it. Two adapters ship:
   - **`chrome-devtools`** (the current grant on both harnesses) — the MCP server must be registered,
     and it launches its **own browser profile**, so it starts signed out. One-time sign-in, then it
     persists. It needs Chromium; on a machine without Google Chrome, pass `--executablePath`
     pointing at Brave or Edge. See README's "Chrome DevTools MCP". On OpenCode configure it under
     `mcp.servers["chrome-devtools"]` (`codemode: false` per the README).
   - **`claude-in-chrome`** — the extension must be installed and connected, and it browses the
     user's own already-signed-in Chrome.

   Never give the agent credentials.
5. Live end-to-end behaviour (real DOM extraction, CAPTCHA handling, redirect discard) is **not
   covered by any automated test**, nor is live OpenCode V2 runtime behavior (real plugin setup,
   Code Mode/direct MCP exposure, foreground `subagent` delivery, hook error propagation) — run the
   manual checklists in [docs/SECURITY.md](../../docs/SECURITY.md), with the user's explicit go-ahead
   before the agent touches their browser.

> ⚠️ `python3` on this machine resolves to the Windows Store shim and fails. Use `node` (or
> `python`/`py` if a Python script is ever added). This is why the guard is Node.
