[← INDEX](INDEX.md)

# Testing & Quality

## Test frameworks in use

| Layer | Framework | Location | Evidence |
|---|---|---|---|
| unit + integration | `node:test` + `node:assert` (no framework, no mocks, no fixtures library) | `test/*.test.js` | [package.json](../../package.json) `"test": "node --test"` |
| policy matrix (in-product) | bespoke 60-case matrix inside the shipping script | `node scripts/guard.js selftest` | [SELFTEST_CASES, guard.js:195-291](../../scripts/guard.js#L195-L291) |
| live browser E2E | **none automated** — manual checklist. The Claude guard *has* been driven live against a real MCP server (`chrome-devtools`) in both directions; a full `find-best-deal` run and any live OpenCode runtime behavior have not | [docs/SECURITY.md](../../docs/SECURITY.md) | plan §5.3 |
| OpenCode plugin (stubbed) | `node:test` with a stubbed OpenCode context | `test/opencode.test.js` | [test/opencode.test.js](../../test/opencode.test.js) |

## Coverage

`npm test` → **202 tests, 202 pass, 0 fail** across 9 files. Verified 2026-12-16 on
`fix/ds-4-find-best-deal-command`.

| File | Tests | Covers |
|---|---|---|
| [test/policy.test.js](../../test/policy.test.js) | 17 | the URL matrix (look-alike hosts, schemes, whitespace/control/backslash, length cap, allow + deny path sets, word-boundary deny semantics, adversarial-suite completeness), `checkTool` both directions (driven off the loaded registry, iterating each adapter's Claude `prefixes` **and** OpenCode `opencode_prefixes`), OpenCode `<server>_<tool>` accept/deny/unconfigured cases, `sourceToBareId` |
| [test/browser.test.js](../../test/browser.test.js) | 20 | `browsers/*.json`, asserted **per adapter** rather than over the union: each shipped adapter's `allow` set, its `opencode_prefixes` (derived from the same server names), its `url_bearing`, its `landing_check` (and that no page-reading tool is ever in it); the Claude `tools:` grant and the OpenCode static `permissions` grant each name exactly one shipped adapter's tool set; static no-model and skill-token/foreground checks; plus `url_bearing`/`landing_check ⊆ allow`, cross-file Claude/OpenCode prefix and tool-name uniqueness, duplicate ids, prefix/bare-name shapes, malformed `opencode_prefixes`, copied arrays, and fail-closed on a missing or empty `browsers/` dir |
| [test/guard.test.js](../../test/guard.test.js) | 28 | spawns the **real script** via `child_process.spawnSync`: exit codes for garbage/empty/non-object stdin, unknown mode, broken `sites/` and `browsers/` dirs, scoping to other agents (renamed default scope `agentic-deal-scout:deal-scout`, old namespace untouched, `DEAL_SCOUT_AGENT_TYPE` seam, scope-before-load ordering), every dangerous tool bare and MCP-prefixed, URL checks, `navigate` without `url`, the `landing_check` gate, every `post` behaviour, exact `selftest OK: 60 cases`, Claude skill spawn-target === exported `AGENT_TYPE`, and safe import of `scripts/guard.js` |
| [test/opencode.test.js](../../test/opencode.test.js) | 10 | stubbed OpenCode context: setup registers skill/command/agent/hooks without reading the registry; skill root substitution/foreground/update-existing; `/find-best-deal` command prompts the session with the skill + args; agent flat id/mode/static-permissions-verbatim/no-model; scoped `execute.before` tool+URL policy and non-`deal-scout` isolation; scope-before-load with per-call env seams; `execute.after` landing block + page-text skip; `sessionAgent` fail-open branches; DS-4 metadata pin |
| [test/adapter.test.js](../../test/adapter.test.js) | 15 | every shipped adapter loads; each `urls.*` template satisfies its own policy; overbroad-`allow` history adapter **rejected**; innocent history adapter **not** falsely rejected; unknown `covers` id rejected; empty `covers` rejected; the same four rules again for a synthetic `kind: "review"` adapter (loads; overbroad `allow` rejected; unknown `covers` id rejected; missing `urls.lookup` and empty `covers` rejected); duplicate ids, hostname shape, missing url templates, empty/malformed dir |
| [test/history.test.js](../../test/history.test.js) | 24 | every rung of the verdict ladder and its boundaries (4% vs 6% above the low, 5%-below and 25%-below cases), the confidence derivation, summary-only and single-year degradation, sparse-data gate, contradictory data, all three invalid-input skips, `analyzeAll` alignment, missing sale-calendar tolerance |
| [test/trust.test.js](../../test/trust.test.js) | 38 | every rung of the four-rung brand ladder and its boundaries (the `brand_store: true` + `third_party_seller: true` case that must be `low`, not `medium`; the rung-0 case that must be `low`, not `none`); each of the eight signals firing and not firing at its threshold; `DISCREDITING_SIGNALS` asserted to exclude `no_brand_store`; peer selection on bare adapter ids (a same-site duplicate is not a peer, a `source`-less candidate is excluded from grouping entirely); the `offsite` block; degradation (`trust` absent / `[]` / `"x"` → `null`, `verified_read > reviews_read` → pair dropped but the block returned); the exported knobs' defaults; `analyzeAll` index alignment |
| [test/score.test.js](../../test/score.test.js) | 42 | ranking formula and both degenerate dimensions, tie-breaks, offer eligibility/non-stacking/implausibility, budget gate agreeing with the rounded `effective_price`, `MIN_RATING` boundaries, must-haves gate fail-closed, field/cap/PII rules, `history` / `delivery` / `trust` / `must_haves_*` retention, malformed `delivery` dropping only the field, the `trust` input's own validation (unknown sub-keys named in `dropped_fields`, the `verified_read ≤ reviews_read` invariant, `offsite` all-or-nothing, the non-object drop), and that the exported knobs still carry their plan-pinned defaults |
| [test/report.test.js](../../test/report.test.js) | 8 | the merged pipeline end to end without a browser: join on `index`, alignment when validation drops a candidate, `--requirement` reaching **both** scorers, a loud non-zero exit on malformed input, R5 — `report.js` resolves `sites/` and the calendar from its own location, not the cwd — and the DS-3 addition: a `trust_assessment` on every candidate **without moving the ranking** |

### Known gaps (explicit, not accidental)

- **Live browser E2E** — real DOM extraction, redirect discard, CAPTCHA stop, and "nothing was
  bought". Manual checklist only (plan §5.3). The `chrome-devtools` grant in particular has never
  been exercised this way: it needs a one-time sign-in in the profile that server launches.
- **Extraction quality** against the real Amazon.in / Flipkart / history-site DOM. These change
  without notice; the agent is designed to report a gap rather than guess.
- **Pin-code delivery** is only as current as the browser window's set location — the agent reads
  the rendered delivery text and cannot click/type to change location; mismatches yield
  `available: null`, not a guessed deliverability.
- **Whether the subagent `tools:` allowlist honours MCP names** — checked live once (H1, passed),
  not covered by an automated test; the hook's default-deny is the backstop. The OpenCode static
  `permissions` grant is pinned to one adapter's action set by a test, but real OpenCode V2
  permission/Code Mode/runtime behavior is unverified (residual R13).
- **OpenCode live runtime** — real `plugin.setup` loading, `execute.before`/`execute.after` error
  propagation, foreground `background: false` subagent report delivery, and browser MCP calls are
  covered only by stubbed `test/opencode.test.js`; manual checklist only (docs/SECURITY.md, R13).
- **Dip-forecast accuracy** — the tests pin *behaviour on synthetic series*; they say nothing about
  whether a prediction is right (residual R6).
- **`MAX_SHORTLIST` = 5 products per site** — an LLM prompt instruction. No script reads it, no hook
  counts calls, no test can assert it. Deliberate soft cap; the residual is extra latency/cost.
- **`reviews_read` is a count the model produced.** No test can assert the agent counted *rendered*
  reviews rather than the listing's own claimed `review_count` — the same class of gap as
  `MAX_SHORTLIST`, and the one way the trust signals go wrong quietly. The prompt states the rule
  twice (`agents/deal-scout.md` step 3), `MIN_REVIEWS_READ` bounds the damage, and the signals are
  informational, so a wrong count cannot re-rank anything. It is not mechanically enforced.
- **Whether `brand_confidence` correlates with authenticity** — a rule over readable signals can be
  satisfied by a convincing counterfeit. Residual R12 in [docs/SECURITY.md](../../docs/SECURITY.md);
  not a testable property of this code.
- **H6, the extraction's central assumption** — whether an amazon.in product page exposes the brand
  attribute, a brand-storefront link, a "Sold by" seller and an inline review list **without a click**
  — **could not be live-checked** in the DS-3 story (the browser profile was unavailable; the recorded
  attempt is [.beads/DS-3/evidence-05.txt](../../.beads/DS-3/evidence-05.txt)). The code is correct
  either way and degrades to `none` when a field is absent; observed live runs have populated these
  fields from Amazon pages, but no automated test proves the extraction.
- **No coverage tool, no lint, no format check, no type check, and no CI** — there is no `.github/`
  directory. Everything runs locally on demand.

## CI gates

**None.** There is no CI configuration in the repo, so nothing blocks a merge mechanically. The
de-facto gate before committing is `npm test` + `node scripts/guard.js selftest`.

## Negative controls (mutation testing)

Security tests are only meaningful if they fail when the defence is removed. Plan §5.4 specifies
**twenty-three** mutation-and-revert controls: fourteen from DS-1/DS-2/DS-3 (8 + 2 + 4) and nine from
DS-4:

1. exact host match → `endsWith` — the `evilamazon.in` / `amazon.in.evil.com` cases must fail
2. remove the try/catch → exit 2 — the garbage-stdin test must fail
3. allow-regex check → deny-only — `/gp/cart/add.html` must fail
4. skip the per-candidate `checkUrl` in score.js — the dropped-URL test must fail
5. make `history.js` ignore `MIN_POINTS` — the sparse-data test must fail
6. disable the adversarial-suite check — the overbroad history adapter must now **load**
7. disable the `covers`-id check — the unknown-id adapter must now **load**
8. remove the `must_haves_reason` strip — the spurious-reason fixture must retain the field
9. revert the `landing_check` gate in `evaluatePost` (scan every matched `post` response again) — the `read_page` selftest row must fail
10. revert `validateBrowsers`' `landing_check ⊆ allow` check — `a landing_check entry must also be in allow` must fail
11. make `trust.js` ignore the sample floor (`MIN_REVIEWS_READ` → `0`) — the `review_sample_too_small` test and the "too small a sample yields no share signal" case must fail
12. remove the `verified_read ≤ reviews_read` check in `score.js`'s `validTrust` — the score-test's "drops the pair but keeps the candidate" case must fail
13. drop the bare-id `!==` in `trust.js`'s peer lookup (any same-`product_key` candidate counts, including one on the same site) — the "same site is not a peer" test and the `price_undercut` boundary test must fail
14. remove the "AND no discrediting signal" clause from rung 2 of the ladder — the `brand_store: true` + `third_party_seller: true` case must return `medium` instead of `low`
15. revert `checkTool`'s OpenCode prefix stripping — `checkTool strips an OpenCode prefix and returns the bare tool name` must fail
16. remove the session-agent scope check in `opencode/index.js` — the `execute.before` scoping test must fail
17. remove `${DEAL_SCOUT_ROOT}` substitution in `opencode/index.js` — the registered-skill root test must fail
18. remove the `allow` permission entries from `opencode/agents/deal-scout.md` — the static grant test must fail
19. remove the deny-all rule from `opencode/agents/deal-scout.md` — the static grant test must fail
20. replace `background: false` in `opencode/skills/find-best-deal/SKILL.md` — the foreground-spawn assertion must fail
21. remove the `evaluatePost` result handling in `execute.after` — the post landing-block test must fail
22. revert the guard default `AGENT_TYPE` to the old name — the default-scope test must fail
23. revert the Claude skill spawn target to the old name — the spawn-pin test must fail

Controls 1–5, 8–23 flip pass → fail; 6–7 flip fail → pass.

**All twenty-three were executed and reverted**, each flipping the test(s) named below, with `cmp` /
`git diff --stat` / `sha1sum` confirming the mutated file byte-identical afterwards. Two controls
deviate from the one-test-each pattern for the same structural reason — a single revert loop covers
two assertions: control 10 (`url_bearing` **and** `landing_check`) and control 11 (the signal test
**and** the knob-defaults test, whose failure is expected rather than a defect). The recorded
results:

| Control | Mutation | Test that failed | Record |
|---|---|---|---|
| 1 | host `===` → `endsWith` | `checkUrl denies hosts that are not exactly an adapter host` | [bead 02](../../.beads/DS-1/br-DS-1-02-policy-policy-and-shop-adapters.md) |
| 2 | `failClosed` → `return 0` | 5 fail-closed tests | [bead 03](../../.beads/DS-1/br-DS-1-03-guard-guard-hook.md) |
| 3 | allow check → `true` | `checkUrl denies mutating and account paths` (**on `/account/login`, not the plan's `/gp/cart/add.html`** — see below) | [bead 02](../../.beads/DS-1/br-DS-1-02-policy-policy-and-shop-adapters.md) |
| 4 | skip per-candidate `checkUrl` | `an off-allowlist url is dropped but the candidate is kept` | [bead 06](../../.beads/DS-1/br-DS-1-06-service-scoring.md) |
| 5 | `MIN_POINTS` 12 → 0 | the sparse-data gate test | [bead 05](../../.beads/DS-1/br-DS-1-05-service-history-verdict-engine.md) |
| 6 | disable adversarial-suite check | `a history adapter with an overbroad allow regex is rejected at load` | [bead 02](../../.beads/DS-1/br-DS-1-02-policy-policy-and-shop-adapters.md) |
| 7 | disable `covers`-id check | `a history adapter covering an unknown shop adapter id is rejected at load` | [bead 02](../../.beads/DS-1/br-DS-1-02-policy-policy-and-shop-adapters.md) |
| 8 | remove `must_haves_reason` strip | `a spurious must_haves_reason is stripped when must_haves_met is true` | [bead 06](../../.beads/DS-1/br-DS-1-06-service-scoring.md) |
| 9 | revert the `landing_check` gate in `evaluatePost` | `allow: a page-text tool response full of off-allowlist URLs is not scanned` (selftest row) | [bead 02](../../.beads/DS-2/br-DS-2-02-guard-config-driven-tool-policy.md) |
| 10 | revert `validateBrowsers`' `landing_check ⊆ allow` check | `a landing_check entry must also be in allow` **and** `a url_bearing entry must also be in allow` | [bead 01](../../.beads/DS-2/br-DS-2-01-policy-browsers-registry-and-loader.md) |
| 11 | `MIN_REVIEWS_READ` 4 → 0 | `review_sample_too_small fires below MIN_REVIEWS_READ`, `a sample below MIN_REVIEWS_READ yields no share signal either way`, **and** `the exported knobs carry their plan-pinned defaults` | [bead 02](../../.beads/DS-3/br-DS-3-02-service-trust-engine.md) |
| 12 | neutralize the pair check in `validTrust` | `a verified_read greater than reviews_read drops the pair but keeps the candidate` | [bead 01](../../.beads/DS-3/br-DS-3-01-data-trust-schema.md) |
| 13 | drop the bare-id guard in the peer lookup | `price_undercut fires at exactly UNDERCUT_PCT and not one point below`, `the same product on the same site is not a peer` | [bead 02](../../.beads/DS-3/br-DS-3-02-service-trust-engine.md) |
| 14 | remove rung 2's `&& !discrediting` | `a brand store plus a third-party seller yields low, not medium` | [bead 02](../../.beads/DS-3/br-DS-3-02-service-trust-engine.md) |
| 15 | remove OpenCode prefix stripping in `checkTool` | `checkTool strips an OpenCode prefix and returns the bare tool name` | [bead 02](../../.beads/DS-4/br-DS-4-02-data-browser-opencode-prefixes.md) |
| 16 | remove session-agent scope check | `execute.before scopes to deal-scout and enforces OpenCode tool and URL policy` | [bead 04](../../.beads/DS-4/br-DS-4-04-opencode-native-plugin.md) |
| 17 | remove `${DEAL_SCOUT_ROOT}` substitution | `the registered skill substitutes the repo root and uses the foreground flat subagent` | [bead 04](../../.beads/DS-4/br-DS-4-04-opencode-native-plugin.md) |
| 18 | remove OpenCode agent `allow` entries | `the OpenCode subagent's static permissions match exactly one shipped adapter's grant` | [bead 03](../../.beads/DS-4/br-DS-4-03-opencode-skill-and-agent.md) |
| 19 | remove OpenCode agent deny-all rule | `the OpenCode subagent's static permissions match exactly one shipped adapter's grant` | [bead 03](../../.beads/DS-4/br-DS-4-03-opencode-skill-and-agent.md) |
| 20 | flip `background: false` to `true` in OpenCode skill | `the registered skill substitutes the repo root and uses the foreground flat subagent` | [bead 04](../../.beads/DS-4/br-DS-4-04-opencode-native-plugin.md) |
| 21 | remove post landing-block handling in `execute.after` | `execute.after blocks off-allowlist landings for deal-scout and skips page-text tools` | [bead 04](../../.beads/DS-4/br-DS-4-04-opencode-native-plugin.md) |
| 22 | revert guard default `AGENT_TYPE` to old namespace | `the default scope is the renamed plugin namespace, and the old namespace is untouched` | [bead 01](../../.beads/DS-4/br-DS-4-01-config-rename-agentic-deal-scout.md) |
| 23 | revert Claude skill spawn target to old namespace | `the Claude skill spawn target matches the exported guard default scope` | [bead 04](../../.beads/DS-4/br-DS-4-04-opencode-native-plugin.md) |

**Control 3's deviation is a finding, not a failure.** The plan expected a deny-only policy to let
`/gp/cart/add.html` through. It does not — deny tokens match at a word boundary, so `add` alone
already catches `add.html`. The defence is therefore *stronger* than §5.4 assumed, and the control
had to flip on `/account/login`, a path **only** the allowlist denies. Read this before "simplifying"
`allow` on the strength of the deny list.

**Controls 11 and 13 are a second finding of the same class — the fixture, not the defence.** The
review-sample fixtures were first written as `reviews_read: MIN_REVIEWS_READ - 1`, which moves *with*
the knob, so mutating the knob changed nothing behavioural and only the knob assertion caught it; they
are now literal (`3`, and the floor itself at `4`). The `price_undercut` boundary case originally used
two cross-site candidates, which control 13 cannot disturb, so it was given a same-site decoy. **A
control that only fails on the knob assertion is not testing the rule** — the bead's Review Notes
record both tightenings. This is the same lesson as control 3: an executed control tells you about the
test as much as about the defence.

Two Claude-path rules have positive tests but **no** mutation control: the Claude `post` redirect
block, and "URL-bearing tool with no `url` ⇒ exit 2"
([bead 03](../../.beads/DS-1/br-DS-1-03-guard-guard-hook.md) observation 3). Neither was reported as hard
to pin; the gap is deliberate rather than an oversight. (The OpenCode post-block path has control 21.)

## Quality conventions that the tests encode

- Test names are behavioural sentences including the negative case — see
  [conventions.md](conventions.md#testing-conventions).
- Assertions are on **exact values derived from the documented formula/spec**, not on observed
  behaviour — e.g. the ranking fixture computes the expected score from
  `W_PRICE × price_score + W_RATING × rating_score` rather than recording what the code happened to
  produce.
- `test/score.test.js` pins the **exported knobs' default values** so a silent retune is caught —
  and `test/trust.test.js` does the same for `trust.js`'s knobs.
- `test/adapter.test.js` iterates `sites/`, so a new adapter is covered without a new test.
