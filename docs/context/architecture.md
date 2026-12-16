[← INDEX](INDEX.md)

# Architecture

## System purpose

A Claude Code and OpenCode plugin (`agentic-deal-scout`) that answers "what is the best product and
best deal for my requirement, across Amazon.in and Flipkart, and should I buy now or wait?" It reads
pages through the user's own already-logged-in browser session and returns a ranked report. It
cannot buy, cannot change account state, cannot handle credentials, and cannot be steered by page
content. India only.

Three design commitments drive everything below:

1. **The model extracts; deterministic scripts judge.** Ranking, the buy/wait verdict and the
   brand-authenticity assessment live in [`scripts/score.js`](../../scripts/score.js),
   [`scripts/history.js`](../../scripts/history.js) and [`scripts/trust.js`](../../scripts/trust.js),
   never in model arithmetic. Same input → same answer.
2. **Read-only is mechanical, not instructional.** A hook
   ([`scripts/guard.js`](../../scripts/guard.js)) denies by default; the path allowlist is the
   control and the deny-list is defence in depth. See [security-and-permissions.md](security-and-permissions.md).
3. **Adding a site is adding a file.** `sites/*.json` is the extension point; no code change.
   See [site-adapters.md](site-adapters.md).

## Tech stack

| Layer | Choice | Version | Evidence |
|---|---|---|---|
| Runtime | Node.js, CommonJS (`"type": "commonjs"`, `'use strict'` per file) | "any recent version" — no engines field | [package.json](../../package.json), [README.md](../../README.md) install section |
| Dependencies | **none** — no `dependencies`, no `devDependencies`; only `node:` builtins (`node:fs`, `node:path`, `node:test`, `node:assert`) | — | [package.json](../../package.json), imports in [policy.js](../../scripts/policy.js#L13-L14) |
| Test framework | `node:test` + `node:assert` | — | [package.json](../../package.json), [test/](../../test) |
| Plugin manifest | Claude Code plugin + marketplace manifests | plugin `0.2.1` | [.claude-plugin/plugin.json](../../.claude-plugin/plugin.json), [marketplace.json](../../.claude-plugin/marketplace.json) |
| OpenCode package | ESM (`"type": "module"`), zero deps, plain `{ id, setup(ctx) }` | `opencode-agentic-deal-scout` `0.2.1` | [opencode/package.json](../../opencode/package.json), [opencode/index.js](../../opencode/index.js) |
| Browser access | The adapter-selected browser MCP tools, overlaid onto that browser's own logged-in session | — | [agents/deal-scout.md](../../agents/deal-scout.md#L4), [opencode/agents/deal-scout.md](../../opencode/agents/deal-scout.md#L4-L13), [browsers/](../../browsers) |
| Hook integration | Claude Code `PreToolUse` / `PostToolUse` command hooks; OpenCode V2 `ctx.tool.hook("execute.before"/"execute.after")` | — | [hooks/hooks.json](../../hooks/hooks.json), [opencode/index.js](../../opencode/index.js#L110-L140) |

There is no build step, no bundler, no transpiler, and no CI. `python3` is deliberately *not*
used (on this machine it resolves to the Windows Store shim) — see plan §3.1 and
§9 "Alternatives considered".

## Components

### 1. Skill — entry point and orchestrator
Claude Code: [`skills/find-best-deal/SKILL.md`](../../skills/find-best-deal/SKILL.md), invoked as
`/agentic-deal-scout:find-best-deal`. OpenCode: [`opencode/skills/find-best-deal/SKILL.md`](../../opencode/skills/find-best-deal/SKILL.md),
registered by the plugin as skill id `find-best-deal` and exposed as the `/find-best-deal` slash
command (the model can also load it via the `skill` tool / `@find-best-deal`).
Both run in the **main thread**. They own preflight (guard selftest and confirming the subagent's
granted browser tools are available), requirements intake, telling the user to log in themselves,
spawning the subagent in the **foreground** (Claude foreground subagent; OpenCode `subagent` with
`background: false`, waiting for its returned report), invoking `report.js`, and presenting the
report. The OpenCode skill uses `${DEAL_SCOUT_ROOT}` for script paths; `opencode/index.js` substitutes
the repo root when registering the skill.

**Invariant:** the main thread never drives the browser itself. The Claude guard is scoped to the
subagent's `agent_type` (`agentic-deal-scout:deal-scout`); the OpenCode guard is scoped to the flat
session agent `deal-scout`; a main-thread browser call is unguarded (residual risk R3 in
[docs/SECURITY.md](../../docs/SECURITY.md)).

### 2. Research subagent
Claude Code: [`agents/deal-scout.md`](../../agents/deal-scout.md) — frontmatter `name: deal-scout`, and
a `tools:` list of exactly the seven read-only tools of **one** shipped browser adapter and nothing
else (no Bash/Read/Write/WebFetch/WebSearch); currently `mcp__chrome-devtools__*`.
OpenCode: [`opencode/agents/deal-scout.md`](../../opencode/agents/deal-scout.md) — V2 frontmatter with
`mode: subagent`, no `model:` key, and `permissions` = deny-all then exactly the seven
`chrome-devtools_*` allow actions. Both bodies carry the same procedure: read the user's
cart/wishlist/saved → search → open ≤5 products per site → extract a fixed field set (including the
`trust` evidence sub-object) → history lookup → off-site review lookup → return one fenced JSON block
(`candidates` / `gaps` / `blocked`). Their prompts are the primary *instructional* control layer; the
guard is the mechanical one. `test/browser.test.js` pins both static grants to one shipped adapter's
`prefixes`/`opencode_prefixes` × `allow` set.

### 3. Guard hook + OpenCode plugin wiring
[`scripts/guard.js`](../../scripts/guard.js) is the pure decision/CLI layer, wired for Claude Code by
[`hooks/hooks.json`](../../hooks/hooks.json) and imported in-process by
[`opencode/index.js`](../../opencode/index.js) for OpenCode:

| Mode | Event | Matcher | Job |
|---|---|---|---|
| `pre` | Claude `PreToolUse`; OpenCode `ctx.tool.hook("execute.before")` | `mcp__.*` (Claude); every tool event + scope check (OpenCode) | deny a tool outside the configured read-only set, or a URL that fails policy → Claude exit 2 / OpenCode throw |
| `post` | Claude `PostToolUse`; OpenCode `ctx.tool.hook("execute.after")` | `mcp__.*` (Claude); every tool event + scope check (OpenCode) | scan the response of a landing-checked tool for URLs; block if any host is off-allowlist (open-redirect catch) |
| `selftest` | (manual / skill preflight) | — | run the 60-case policy matrix; non-zero on any miss |

Claude scoping is inside the guard, not the matcher: `payload.agent_type !== AGENT_TYPE` (default
`"agentic-deal-scout:deal-scout"`) returns allow unconditionally
([guard.js:32](../../scripts/guard.js#L32), [:176](../../scripts/guard.js#L176)) — and the `run()`
entry point returns **before either registry is loaded**, so a broken `sites/` or `browsers/` cannot
block another agent's call now that the matcher fires on every MCP tool
([guard.js:315](../../scripts/guard.js#L315)). OpenCode scopes by the session agent resolved with
`ctx.session.get({sessionID})` and enforces only when it equals `"deal-scout"`; registry dirs are
resolved and loaded **inside each hook callback after the scope gate**, so a broken registry fails
closed only for `deal-scout` calls ([opencode/index.js:74-140](../../opencode/index.js#L74-L140)).
`guard.js` runs `main()` only under `require.main === module` and exports `evaluatePre`,
`evaluatePost`, `collectUrls`, `AGENT_TYPE` ([guard.js:372-374](../../scripts/guard.js#L372-L374)).

### 4. Policy — the shared, pure decision layer
[`scripts/policy.js`](../../scripts/policy.js). No I/O beyond reading `sites/*.json` (the URL policy)
and `browsers/*.json` (which browser tools exist). Exports `checkTool(tool, browsers)`, `checkUrl`,
`loadSites`, `validateSites`, `loadBrowsers`, `validateBrowsers`, `sourceToBareId` and the vocabulary
constants. `checkTool` strips both Claude `prefixes` (`mcp__<server>__`) and OpenCode
`opencode_prefixes` (`<server>_`); `validateBrowsers` requires non-empty `opencode_prefixes` and
enforces uniqueness across the union with Claude prefixes. **Both** hook paths and the scorer call in
here — a mistake in this file is a mistake in every layer
([policy.js:8-10](../../scripts/policy.js#L8-L10)).

### 5. Scorer / report validator
[`scripts/score.js`](../../scripts/score.js). Treats the agent's output as hostile data:
allowlisted fields only, strings capped at 300, numbers bounded at 10 000 000, every `url`
re-checked with `checkUrl`, free-text scrubbed for PII. Computes `effective_price`, `rating_adj`,
`flags`, `best_product`, `best_deal`, `product_groups`. Constants (`W_PRICE = 0.4`,
`W_RATING = 0.6`, `MIN_RATING = 3.5`, `PRIOR_MEAN = 4.0`, `PRIOR_N = 20`) are exported knobs.

### 6. History engine
[`scripts/history.js`](../../scripts/history.js). Validates the `history` sub-object, computes
`vs_average` / `vs_lowest` / `typical_low_window` / `next_dip_estimate`, and returns a verdict from
the fixed ladder `buy_now | wait | no_signal` with confidence `high | medium | low | none`.

### 7. Trust engine
[`scripts/trust.js`](../../scripts/trust.js). Validates the `trust` sub-object, fires the eight
signals, and returns `brand_confidence` (`high | medium | low | none`) with the signals and the facts
behind it. A **sibling** of `history.js`, not an addition to `score.js`: shape and bound validation
stays in `score.js` and the semantic rule lives here, so one rule has one home. It is the only engine
that reads the **whole** candidate array rather than one candidate at a time — cross-site
corroboration groups on `product_key` and compares bare adapter ids ([`peerSets`,
trust.js:250-273](../../scripts/trust.js#L250-L273)). Exported knobs: `BRAND_CONFIDENCES`,
`SIGNALS`, `DISCREDITING_SIGNALS`, `MIN_REVIEWS_READ`, `UNVERIFIED_SHARE_MAX`, `UNDERCUT_PCT`,
`RATING_GAP`, `CAVEAT`. It never re-ranks: the label is *evidence*, and `trust_assessment` is merged
after `score()` has already decided `best_product` / `best_deal`.

### 8. Report CLI — the single deterministic entry point
[`scripts/report.js`](../../scripts/report.js). Reads the agent's JSON on stdin, takes
`--requirement <json>`, calls `score()`, `analyzeAll()` and `analyzeTrust()` **independently over the
same raw candidate array** (none feeds another), and re-joins them on `candidate.index` so they stay
aligned even when validation drops candidates ([report.js:35-57](../../scripts/report.js#L35-L57)).

### 9. Data
`sites/*.json` (site adapters), `browsers/*.json` (browser tool registry: Claude `prefixes` +
required OpenCode `opencode_prefixes`, `allow`, `url_bearing`, `landing_check`) and
`data/sale-calendar.json` (8 approximate Indian sale windows, `{name, months[]}`). All three are
data so that a new site, a new browser or a shifted sale window is a JSON edit.

## Cross-cutting concerns

| Concern | How it works here | Evidence |
|---|---|---|
| **Enablement / gating** | Default-deny tool allowlist (from `browsers/*.json`) + per-site path allowlist (from `sites/*.json`, matched in `policy.js`); the tool allowlist is consumed by the hook, the path allowlist by both the hook (enforcement) and the scorer (report re-check) | [browsers/](../../browsers), [policy.js:111-115](../../scripts/policy.js#L111-L115) |
| **Failure policy** | **Fail closed.** Any throw, unparseable stdin, or broken adapter → exit 2 (which is what blocks a tool call; every other non-zero exit fails open). `guard.js` catches everything on purpose ([guard.js:181-184](../../scripts/guard.js#L181-L184), [:323-331](../../scripts/guard.js#L323-L331)) | [docs/SECURITY.md](../../docs/SECURITY.md) R1 |
| **Error handling** | Plain `Error` with a message naming the file and the problem (`sites/x.json: "allow" must be …`). `report.js` returns exit 2 with a stderr message rather than printing a partial report | [policy.js:167-169](../../scripts/policy.js#L167-L169), [report.js:89-95](../../scripts/report.js#L89-L95) |
| **Logging / observability** | No logger and no `console.*`. Hooks write the block reason to **stderr**; the PostToolUse decision goes to **stdout** as JSON. `report.js` prints the report to stdout, errors to stderr | [guard.js:64-66](../../scripts/guard.js#L64-L66), [:318](../../scripts/guard.js#L318) |
| **Config** | `CLAUDE_PLUGIN_ROOT` for Claude skill paths; `DEAL_SCOUT_ROOT` in the OpenCode skill (substituted by `opencode/index.js` at registration); `DEAL_SCOUT_SITES_DIR` / `DEAL_SCOUT_BROWSERS_DIR` override the two registries (**test seams only**, read per OpenCode hook callback); `DEAL_SCOUT_AGENT_TYPE` overrides the Claude scope (a portability seam, not a knob) | [guard.js:32](../../scripts/guard.js#L32), [:56-60](../../scripts/guard.js#L56-L60), [opencode/index.js:84-94](../../opencode/index.js#L84-L94), [build-and-run.md](build-and-run.md) |
| **Persistence** | **None.** The plugin writes nothing to disk by design (R9 in plan §2). The only file it touches is the temp file the skill writes from the agent's stdout to feed `report.js` (both harness skills) | plan §2 R9, [SKILL.md](../../skills/find-best-deal/SKILL.md) step 4, [opencode/skills/find-best-deal/SKILL.md](../../opencode/skills/find-best-deal/SKILL.md) step 4 |
| **Output trust boundary** | Agent JSON → validated as untrusted data → report; the skill treats the report as data too | [score.js:5-10](../../scripts/score.js#L5-L10) |

## Component diagram

```mermaid
flowchart TB
  subgraph main["Main thread"]
    Skill["Skill: find-best-deal<br/>Claude SKILL.md / OpenCode SKILL.md"]
  end

  subgraph agent["Subagent (foreground)"]
    Scout["deal-scout<br/>agents/deal-scout.md"]
  end

  Browser[("Logged-in browser session<br/>Amazon.in / Flipkart / history sites")]
  Hook["hooks/hooks.json (Claude)<br/>opencode/index.js (OpenCode)"]
  Guard["scripts/guard.js"]
  Policy["scripts/policy.js"]
  Adapters[("sites/*.json")]
  Calendar[("data/sale-calendar.json")]
  Report["scripts/report.js"]
  Score["scripts/score.js"]
  History["scripts/history.js"]
  Trust["scripts/trust.js"]

  Skill -->|"selftest"| Guard
  Skill -->|"spawn + requirement + adapters"| Scout
  Scout -->|"7 read-only tools"| Browser
  Browser -.->|"PreToolUse / PostToolUse (Claude)<br/>execute.before / after (OpenCode)"| Hook
  Hook -->|"node guard.js pre / post; evaluatePre / Post"| Guard
  Guard --> Policy
  Policy --> Adapters
  Scout -->|"fenced JSON: candidates/gaps/blocked"| Skill
  Skill -->|"stdin JSON + --requirement"| Report
  Report --> Score
  Report --> History
  Report --> Trust
  Score --> Policy
  History --> Calendar
  Report -->|"merged report JSON"| Skill
```

## External integrations

| External thing | Role | Wired in at | If it is unavailable |
|---|---|---|---|
| The granted adapter's browser MCP tools — Claude `mcp__chrome-devtools__*` / `mcp__claude-in-chrome__*` / `mcp__Claude_Browser__*`, OpenCode `chrome-devtools_*` / `claude-in-chrome_*` / `Claude_Browser_*` (both adapters in [browsers/](../../browsers)) | the only way the plugin sees a page | Claude `tools:` frontmatter + OpenCode `permissions` block; the `browsers/` registry matching `prefixes`/`opencode_prefixes` | skill preflight stops the run and tells the user to install/enable the browser the registry names |
| OpenCode V2 server plugin package | loads the skill/agent/hooks natively | `plugins: [{ "package": "<repo>/opencode" }]` + `/reload` | skill preflight / README instructs install; plugin setup fails visibly if static files are missing |
| `www.amazon.in` / `amazon.in`, `www.flipkart.com` / `flipkart.com` | shop adapters | [sites/amazon-in.json](../../sites/amazon-in.json), [sites/flipkart.json](../../sites/flipkart.json) | adapter invalid → guard fails closed (run stops, nothing proceeds) |
| Price-history sites | `kind: "history"` adapter → `urls.lookup` | [sites/spendmitra.json](../../sites/spendmitra.json) (`covers: amazon-in, flipkart`) | `history` key omitted per candidate, one aggregated gap note, verdict `no_signal` |
| Off-site review sources | `kind: "review"` adapter → `urls.lookup` | [sites/91mobiles.json](../../sites/91mobiles.json) (`covers: amazon-in, flipkart`, phone pages) | `trust.offsite` omitted; no gap note (a product having no off-site source is normal), and the assessment degrades to what the page and the other marketplace show |
| Node.js binary | runs the hook and the scripts | hook `command` strings, skill preflight | guard selftest preflight fails → skill stops (this is the one failure the hook cannot cover) |

The plugin opens **no** network sockets of its own — the browser does all the talking
([docs/SECURITY.md](../../docs/SECURITY.md) "What the plugin can and cannot do").

## Known structural gaps

**Price history and off-site reviews now have shipped adapters, with coverage gaps.** SpendMitra
(`sites/spendmitra.json`, `kind: "history"`) renders current, lowest/highest with dates and average as
text without a click and is looked up by a title-derived slug; 91mobiles (`sites/91mobiles.json`,
`kind: "review"`) exposes a phone's aggregate rating and ratings count without a click. A lookup
that 404s, lacks values, or is blocked still degrades: history omits the `history` key with an
aggregated gap note and verdict `no_signal`, and off-site review omits `trust.offsite` silently.
The earlier site surveys remain the historical record in
[`.beads/DS-1/evidence-04.txt`](../../.beads/DS-1/evidence-04.txt) and
[`.beads/DS-3/evidence-05.txt`](../../.beads/DS-3/evidence-05.txt).

**Pin-code delivery is read-only by design.** The agent can read the delivery/location text the page
renders and emit a `delivery` object when `requirement.pin_code` is supplied, but it cannot click or
type to change a marketplace location; the skill asks the user to set the pin in the browser window.
When the page's location does not match, the agent emits `available: null` rather than guessing.

The **other** half of the authenticity check — cross-site corroboration — needs no adapter at all and
does run, off the same `product_key` grouping the ranking already computes.
