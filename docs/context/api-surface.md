[← INDEX](INDEX.md)

# Interfaces & Entry Points

There is **no HTTP API, no MCP server of its own, no queue, no cron, and no network client**. The
interfaces in this plugin are: the Claude Code **hook protocol**, the native OpenCode **plugin hook
surface** (`ctx.tool.hook("execute.before"/"execute.after")` + skill/agent transforms), three **CLI
entry points**, the **module exports** other scripts call, and the **agent↔skill JSON contract**.
(`cli-and-tooling.md` was not generated separately — this file is its content.)

## Claude Code hook protocol

Wired in [hooks/hooks.json](../../hooks/hooks.json); implemented in
[scripts/guard.js](../../scripts/guard.js). The guard is a **command hook**: Claude Code writes a
JSON payload to the process's **stdin** and reads the **exit code** (and stdout, for `post`).

| Hook | Matcher | Command | On block |
|---|---|---|---|
| `PreToolUse` | `mcp__.*` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/guard.js" pre` | **exit 2** (+ reason on stderr) |
| `PostToolUse` | `mcp__.*` | `… guard.js post` | exit 0 + stdout `{"decision":"block","reason":"…"}` |

### Payload fields the guard reads

| Field | Used by | Notes |
|---|---|---|
| `agent_type` | both | **scope gate.** Anything other than `"agentic-deal-scout:deal-scout"` → allow, unconditionally ([guard.js:32](../../scripts/guard.js#L32), [:176](../../scripts/guard.js#L176); `run()` returns before either registry is loaded, [:315](../../scripts/guard.js#L315)) |
| `tool_name` | `pre` | bare or MCP-prefixed; `checkTool(tool, browsers)` strips a configured prefix |
| `tool_input.url` | `pre` | checked with `checkUrl` when present, **and required** for `navigate` (missing → exit 2, fail closed) |
| `tool_response` (fallback `tool_result`) | `post` | walked for `http(s)://…` strings, depth ≤ 20, first 50 only |

### Exit codes

| Code | Meaning |
|---|---|
| `0` | allow |
| `2` | **block.** This is the only blocking code — every other non-zero exit fails **open**, which is why every error path is converted to 2 ([guard.js:181-184](../../scripts/guard.js#L181-L184)) |

`selftest` is not a hook mode; it is the 60-case matrix run by hand and by the skill's preflight,
printing `selftest OK: 60 cases` and exiting 0.

### Why the two adapters disagree about `url_bearing`

This is the clearest example of the registry being consulted rather than the code assuming:
`url_bearing` is per-adapter, and the two shipped adapters answer differently for the "open a tab"
tool.

- `tabs_create_mcp` (Claude in Chrome) is **not** `url_bearing`: it takes no parameters, so it opens
  a blank tab and the URL is checked on the `navigate` that follows.
- `new_page` (chrome-devtools) **is** `url_bearing`: it takes a `url` and loads it, so the URL is
  checked on that call. A `new_page` with no `url` therefore blocks.

`navigate` / `navigate_page` **without** a `url` is a contract violation and blocks either way
([guard.js:102-104](../../scripts/guard.js#L102-L104)).

## OpenCode plugin surface

Package: [opencode/package.json](../../opencode/package.json) (ESM, zero dependencies) →
[opencode/index.js](../../opencode/index.js) default `{ id: "deal-scout", async setup(ctx) }`.

| Hook / API | Behaviour | Evidence |
|---|---|---|
| `ctx.skill.transform` | registers skill `find-best-deal` from `opencode/skills/find-best-deal/SKILL.md`; substitutes `${DEAL_SCOUT_ROOT}` with the repo root using forward slashes; `autoinvoke: true`; update-if-present else add | [opencode/index.js:47-59,99-103](../../opencode/index.js#L47-L59) |
| `ctx.agent.transform` | registers flat agent `deal-scout` with `mode: subagent`, body + static `permissions` parsed verbatim from `opencode/agents/deal-scout.md`; **no `model`** assigned | [opencode/index.js:60-72,105-108](../../opencode/index.js#L60-L72) |
| `ctx.command.transform` | registers `/find-best-deal` slash command; execute calls `ctx.session.prompt` with "Use the find-best-deal skill…" plus the command arguments | [opencode/index.js:110-123](../../opencode/index.js#L110-L123) |
| `ctx.tool.hook("execute.before")` | session agent via `ctx.session.get({sessionID})`; enforce only when `agent === "deal-scout"`; resolve registry dirs from env **inside callback after scope**; `evaluatePre`; `code === 2` → `throw new Error(reason)` | [opencode/index.js:74-93,124-133](../../opencode/index.js#L74-L93) |
| `ctx.tool.hook("execute.after")` | same scope + per-call registry load; `evaluatePost`; `{decision:"block"}` → throw to discard the result | [opencode/index.js:135-154](../../opencode/index.js#L135-L154) |

Setup reads no registry (registration survives a broken `sites/` or `browsers/` dir); a missing
sessionID, absent/non-function `ctx.session.get`, or throwing lookup leaves the call untouched
(residual R13). Returns a cleanup disposing both hook registrations. Tool names arrive as OpenCode
`<server>_<tool>` (e.g. `chrome-devtools_list_pages`); `checkTool` strips `opencode_prefixes` as well
as Claude `prefixes`. The OpenCode agent grant is the static `permissions` block in
[opencode/agents/deal-scout.md](../../opencode/agents/deal-scout.md), not an `opencode/index.js`
constant.

## CLI entry points

All three run under plain `node`, with no arguments beyond those below, no subcommand framework,
and no `--help`.

| Command | stdin | stdout | Exit |
|---|---|---|---|
| `node scripts/guard.js pre` | hook payload JSON | — (reason on stderr when blocking) | 0 / 2 |
| `node scripts/guard.js post` | hook payload JSON | `{"decision":"block","reason":…}` when blocking, else nothing | 0 |
| `node scripts/guard.js selftest` | — | `selftest OK: 60 cases` | 0 ok / 1 on any miss / 2 on a load or payload error |
| `node scripts/report.js [--requirement <json>]` | agent JSON | merged report JSON (2-space indented) | 0 / 2 |

- `report.js --requirement` takes **one JSON object as the next argv element**
  ([requirementFromArgv, report.js:69-75](../../scripts/report.js#L69-L75)). Absent flag →
  `requirement` is simply undefined and left out; present but unparseable → throws → exit 2.
- Both write human-readable errors to stderr prefixed with the script name
  (`deal-scout report: …`, `deal-scout guard: …`).
- `report.js` is also importable: `require('./report').buildReport(input, adapters, saleCalendar)`
  ([report.js:94](../../scripts/report.js#L94)).

## Module exports (programmatic surface)

| Module | Exports | Consumed by |
|---|---|---|
| [policy.js](../../scripts/policy.js#L422-L433) | `DENY_VOCABULARY`, `ADVERSARIAL_PATHS`, `MAX_URL_LENGTH`, `checkTool`, `checkUrl`, `loadSites`, `validateSites`, `loadBrowsers`, `validateBrowsers`, `sourceToBareId` | `guard.js`, `score.js`, `report.js`, tests |
| [score.js](../../scripts/score.js#L493-L512) | the tunable knobs (`W_PRICE`, `W_RATING`, `MIN_RATING`, `PRIOR_MEAN`, `PRIOR_N`, `INFLATED_MRP_PCT`, `MIN_REVIEWS`, `MAX_STRING_LENGTH`, `MAX_NUMBER`), `CANDIDATE_FIELDS`, `OFFER_KINDS`, `REDACTED`, `score`, `sanitize`, `applyOffers`, `adjustedRating`, `passesMustHaves`, `validateCandidate` | `report.js`, `trust.js`, tests |
| [history.js](../../scripts/history.js#L296-L307) | `MIN_POINTS`, `MAX_POINTS`, `BUY_WITHIN_PCT`, `IMPLAUSIBLE_BELOW_PCT`, `VERDICTS`, `CONFIDENCES`, `CAVEAT`, `analyze`, `analyzeAll`, `loadSaleCalendar` | `report.js`, tests |
| [trust.js](../../scripts/trust.js#L414-L425) | `BRAND_CONFIDENCES`, `SIGNALS`, `DISCREDITING_SIGNALS`, `MIN_REVIEWS_READ`, `UNVERIFIED_SHARE_MAX`, `UNDERCUT_PCT`, `RATING_GAP`, `CAVEAT`, `analyze`, `analyzeAll` | `report.js`, tests |
| [report.js](../../scripts/report.js#L101) | `buildReport` | tests |
| [guard.js](../../scripts/guard.js#L374) | `AGENT_TYPE`, `evaluatePre`, `evaluatePost`, `collectUrls` (CLI `main()` runs only when `require.main === module`) | `opencode/index.js`, tests |
| [opencode/index.js](../../opencode/index.js#L96) | default `{ id: "deal-scout", setup }` (OpenCode plugin entrypoint) | OpenCode runtime, tests |

`MAX_REVIEWS_READ` (score.js) and `TRUST_FIELDS` are deliberately **not** exported: the first is a
validation bound beside `MAX_NUMBER`, not a tunable, and the second is an internal list. `trust.js` is
the only module that imports from a sibling engine's public surface rather than only from `policy.js`
— it takes `MAX_NUMBER`, `MAX_STRING_LENGTH` and `sanitize` from `score.js` ([trust.js:19-20](../../scripts/trust.js#L19-L20)),
which is also why `MAX_REVIEWS_READ` sits in `score.js`: the import direction is one-way and a
reverse import would close a require cycle.

`guard.js` now exports its pure evaluators and guards its own CLI with `require.main === module`
([guard.js:372-374](../../scripts/guard.js#L372-L374)), so importing it neither reads stdin nor
exits. `report.js` uses the same `require.main === module` guard.

## Agent ↔ skill contract

The subagent returns **one fenced JSON block** with exactly three top-level keys
([deal-scout.md](../../agents/deal-scout.md) step 6; same contract in the OpenCode copy
[opencode/agents/deal-scout.md](../../opencode/agents/deal-scout.md)):

| Key | Shape | Contract |
|---|---|---|
| `candidates` | candidate objects (see [data-model.md](data-model.md)) | the only field list the scorer accepts |
| `gaps` | string[] | **≤ 5 lines**; `login_required` entries first, then one aggregated line per gap *type* with an accurate count |
| `blocked` | array, one entry per CAPTCHA/interstitial page | outside `gaps`, so it never competes for the 5-line budget |

The `requirement` is **not** in that JSON — the skill holds it and passes it to `report.js` via
`--requirement`. `pin_code` is passed through to the agent and ignored by the scorer. This is the
single most common way to silently break the pipeline
([§3.7 step 4](../../docs/planning/DS-1-deal-scout-plugin.md)).

The subagent's own tool surface is a contract too. On Claude Code frontmatter `tools:` lists exactly
the seven read-only tools of one shipped browser adapter; on OpenCode the static `permissions` block
lists deny-all followed by the same seven tools under `<opencode_prefix><tool>` action names
(`chrome-devtools_*`). Both adapters exclude their own network and script tools —
`read_network_requests` / `list_network_requests` because request data can carry session headers,
`javascript_tool` / `evaluate_script` because they run arbitrary code in the page. Both grants are
hand-written; *which browser server and tool names exist* is configuration, in
[`browsers/`](../../browsers) (two adapters ship, each with `prefixes` and required
`opencode_prefixes`), and the guard enforces that registry
([validateBrowsers, policy.js:342-403](../../scripts/policy.js#L342-L403)).
[test/browser.test.js](../../test/browser.test.js) asserts each grant names exactly one shipped
adapter's tool set, so grants and registry cannot drift apart silently.

## Scheduled / async triggers

None. Nothing runs on a timer, nothing consumes or produces a message, and no background job exists.
Every interface above fires only as part of a single interactive
`/agentic-deal-scout:find-best-deal` run on Claude Code or a `find-best-deal` skill session on
OpenCode.
