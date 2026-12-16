# OpenCode bundle

Native OpenCode V2 plugin for `agentic-deal-scout`: read-only shopping research across Amazon.in and
Flipkart, including price-history verdicts and brand-authenticity evidence.

## Layout

| Path | What it is |
| --- | --- |
| `package.json` | ESM package manifest (`opencode-agentic-deal-scout`, zero dependencies). |
| `index.js` | Default `{ id: "deal-scout", setup(ctx) }`: registers the skill, `/find-best-deal` command, subagent, and scoped tool hooks. |
| `skills/find-best-deal/SKILL.md` | OpenCode-native skill (uses the `${DEAL_SCOUT_ROOT}` root placeholder). |
| `agents/deal-scout.md` | OpenCode-native `deal-scout` subagent: `mode: subagent`, deny-all permissions + exact seven-tool allow list, no `model:` key. |
| `../test/opencode.test.js` | Stubbed-context tests for registration, policy hooks, and metadata pins. |

## Install

Add the package directory to `~/.config/opencode/opencode.json(c)` (or a project config):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    { "package": "<absolute path to agentic-deal-scout>/opencode" }
  ],
  "mcp": {
    "servers": {
      "chrome-devtools": {
        "type": "local",
        "command": [
          "npx", "-y", "chrome-devtools-mcp@latest",
          "--no-performance-crux", "--no-usage-statistics"
        ],
        "codemode": false
      }
    }
  }
}
```

Then `/reload` (config edits are watched too). Run `/find-best-deal` (or mention `@find-best-deal`).
The skill spawns the flat `deal-scout` subagent foreground with `background: false` and waits for its
returned report before scoring.

## Native plugin vs static fallback

- **Native plugin (recommended):** `index.js` registers the `find-best-deal` skill (with the repo root
  substituted for `${DEAL_SCOUT_ROOT}`) and the `/find-best-deal` slash command, registers `deal-scout`
  with the static permissions from
  `agents/deal-scout.md` verbatim, and enforces the URL/tool/landing policy through
  `ctx.tool.hook("execute.before")` → `evaluatePre` and `execute.after` → `evaluatePost`, scoped to the
  `deal-scout` session agent. Registry dirs are read per hook call after the scope gate;
  `DEAL_SCOUT_SITES_DIR` / `DEAL_SCOUT_BROWSERS_DIR` remain test seams.
- **Static fallback:** copy `skills/find-best-deal/SKILL.md` to
  `.opencode/skills/find-best-deal/SKILL.md` and `agents/deal-scout.md` to
  `.opencode/agents/deal-scout.md`; replace `${DEAL_SCOUT_ROOT}` in the skill with the absolute repo
  root using forward slashes. This install has **no guard hooks** — only the agent's deny-all
  `permissions` grant. Do not use it where the URL/tool guard matters.

Registering the skill/agent is model-independent: no `model:` key is set. The browser grant is pinned
to one shipped adapter's `opencode_prefixes` × `allow` action set by `test/browser.test.js`.

## Test

From the repo root:

```bash
npm test                         # includes test/opencode.test.js
node scripts/guard.js selftest   # selftest OK: 60 cases
```

Live OpenCode V2 behavior (real plugin loading, Code Mode/direct MCP exposure, foreground subagent
report delivery, and real hook error propagation) is not automated — treat it as unverified residual
R13 in `../docs/SECURITY.md` and run the OpenCode manual checklist there before relying on it.
