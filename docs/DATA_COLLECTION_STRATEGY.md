# Data Collection Strategy — PermitCheck

**Owner:** Cameron Wiley
**Author:** drafted by AI coding agent, 2026-06-03
**Status:** Proposal for review. Strategy only — no feature code ships with this document.

This document answers one question: *what data does PermitCheck need to collect, from
where, at what cost, to win Phase 1 (point-of-transaction $29 report) and prepare for
Phase 2 (carrier risk-pricing dataset) — without over-investing in Phase 2 today.*

Strategic frame is settled and not relitigated here: **Phase 1 wins on geographic
breadth; Phase 2 reuses the same engine for carriers.** See §"Conflicts & defaults" for
where the two phases pull against each other and which wins.

Every recommendation carries a cost in **engineer-weeks** and **external $** (per-report
and at volume). Recommendations I can't cost are marked *"unestimated — needs spike."*

Cost assumptions used throughout (stated once, here):

- **Cadence:** one maintainer + AI pairing. I treat **1 engineer-week ≈ 4 focused build-days.**
- **REAPI** (`/v2/PropertyDetail`): ~$0.10–0.50 per call (per the header comment in
  `src/lib/property-data.ts`). I model **$0.30** as the planning midpoint.
- **Google Places Text Search** (planned for `normalize`, PR6): ~$0.032 per request at
  current Google pricing. Effectively free at MVP volume.
- **Accela scraping:** $0 marginal API/vendor cost (public Citizen Access portal). The
  real cost is **compute + latency + fragility**, not dollars.
- **Anthropic** costs are out of scope here except where a data-collection choice changes
  the per-report LLM bill against the $2.00 ceiling.

---

## 1. Verified state (audited 2026-06-03)

I re-verified every claim against the repo on branch
`claude/data-collection-strategy-doc-8x7gy`. Two findings contradict the assumptions the
task brief inherited from a prior audit; I flag both prominently because they change the
recommendation.

### 1.1 Audit checklist (the six required confirmations)

| # | Item | Verified finding | Source |
|---|------|------------------|--------|
| 1 | Working scraper jurisdictions | **Two, both Accela:** `ATLANTA_GA`, `GWINNETT_GA`. No others added. Atlanta scrapes only the **Building** module — Electrical/Plumbing/Mechanical/Fire are commented out ("temporarily disabled… re-enable after retry logic or Accela API access"). | `src/lib/accela/jurisdictions.ts:30-94`, `:45-46` |
| 2 | Scrape vs. Accela API | **Playwright HTML scraping only.** `ACCELA_APP_ID/SECRET/ENVIRONMENT` exist in `env.ts` (optional) and `.env.example`, but **no code reads them** — grep for app_id/oauth/construct/v4 in `src/lib/accela/*` returns nothing. The env comment even says so: *"optional — current scraper goes through the public portal."* | `src/lib/env.ts:77-80`, `src/lib/accela/scraper.ts` (no API refs) |
| 3 | Agent steps/tools real vs. stub | **All 8 steps and all 6 tools throw `"… not implemented (PR3 scaffold)"`.** This includes the deterministic `normalize` and `parcel` steps. The agent loop does not execute. | `grep "not implemented" src/lib/agent/{steps,tools}/*` — 14 hits |
| 4 | Staging blocker still gating? | **No — partially cleared (see §1.2).** The roadmap doc still says ⏸, but git history shows the migration chain landed on prod. | git log; `docs/PR_ROADMAP.md` (stale) |
| 5 | Attestation schema shape | `attestation_status` enum = `finaled / issued_open / expired_unfinaled / void / incomplete_data`; aggregates `system_attestation_profile` (roof/electrical/plumbing/hvac/structural) + `unattested_systems[]`. **But:** these live only as a *documented reservation* — a load-bearing comment in `schemas.ts` and the spec in `PR9_SCOPE.md`. The actual Zod fields are **not yet in the schema**, and migration 019 stores them inside `reports_v2.report_json` (JSONB), **not as discrete columns**. | `src/lib/agent/schemas.ts:15-25`, `docs/PR9_SCOPE.md:39-73`, `019_per_property_cache_schema.sql:205` |
| 6 | Cache TTL & table boundary | Confirmed: `properties` / `permits_v2` are **property-keyed, no `user_id`**, authenticated SELECT (cache hit benefits all users), service-role writes only. **30-day TTL enforced in code, not schema.** `permits_v2` has `UNIQUE(jurisdiction, permit_number)` to prevent duplicate scrapes. | `019_per_property_cache_schema.sql:76-154`, table comments |

### 1.2 Correction #1 — the migration/staging chain has largely CLEARED

The task brief (inheriting `PR_ROADMAP.md`, last updated **April 2026**) states the
forward build is gated on a staging blocker: ledger-backfill ⏸ → cache schema → webhook
handoff → deterministic steps → eval → agent loop. **Git history says otherwise.** The
roadmap is ~2 months stale. Actual merged state:

```
01bfa63  PR1.5 + PR2.5/2.6 + PR2.7 + PR2.8        (016 backfill, 017 RLS hardening)
5f4431c  PR2: validated env + logger
1ee70c2  PR3: Inngest + Anthropic SDK scaffold
5d8a360  PR4: per-property cache schema — "019 applied to prod"
fb45f1d  020: reports_v2 FK fix
ed60613  PR5: Stripe webhook → Inngest handoff (USE_INNGEST_REPORTS-gated)
47f7035  D33 amendment — flip on prod Vercel directly until staging exists
```

The team did **not** wait for staging. Per **DECISIONS D33 (amended 2026-04-30)** and
**D26**, with no staging environment in existence, the rule collapsed to *"flip flags and
apply migrations on prod directly, reviewed line-by-line, until staging exists."* Migration
019 (the per-property cache) is live on prod. PR5's webhook→Inngest handoff is merged
behind `USE_INNGEST_REPORTS`.

**What this means for data strategy:** the blocker that the brief treats as the gate is no
longer the gate. The real, current gate on the agent path is **PR6** (deterministic
`normalize` + `parcel`), which the roadmap lists as blocked-on-PR3+PR4 — both now merged —
so **PR6 is actually ready to start, not blocked.** After PR6 comes PR7 (eval harness +
Cameron's Greenwich fixture) and then PR9+ (the LLM steps). Staging still doesn't exist,
but the project has explicitly chosen to absorb that risk rather than be blocked by it.

I carry this corrected picture through the rest of the document. (See §"Blockers" for the
residual staging risk, which is real but no longer a hard stop.)

### 1.3 Correction #2 — D29/D30 are phantom citations; do not treat as ratified

The carrier (Phase 2) and buyer's-agent strategy is attributed throughout the repo to
decision entries **"D29"** and **"D30"** — in `src/lib/agent/schemas.ts:23`
("locked by D29/D30 strategic decisions") and across `docs/PR9_SCOPE.md` (D29 = carrier,
D30 = buyer's-agent). **Those entries do not exist.** `docs/DECISIONS.md` runs D1–D27,
then jumps to D32–D35. D28–D31 are absent.

I treat carrier/agent framing as **Cameron's stated direction, informally captured** — not
as a ratified decision — and I do not cite D29/D30 as authority anywhere in this document.
This is a documentation defect worth fixing in a separate `docs:` PR (either add the
missing entries or correct the references), but it does not change the strategy: the
*direction* is real, only the *citation* is broken.

### 1.4 Other verified ground truth

- **No `/evals/` directory, no golden-set harness.** Greenwich St SW exists only as inline
  test data / intended fixture (D16). There is no automated way to verify scraper
  correctness today.
- **Legacy path is what runs in production.** `src/lib/summary.ts` (519 lines) calls REAPI
  enrichment + Accela scrape, then a single Sonnet call (`claude-sonnet-4-20250514` via raw
  fetch with retry) — not the 8-step Opus pipeline. This is the $9.99/$29 product live
  today. The new agent path is dark behind `USE_INNGEST_REPORTS`.
- **Scraper resilience is partial.** `scraper.ts` has retry (`MAX_ATTEMPTS=2`,
  `RETRY_DELAY_MS=8000` — fixed, *not* exponential) and **search fallbacks** (street-name-
  only, ±1 adjacent house number). It does **not** have a true circuit breaker, despite
  CLAUDE.md's "exponential backoff and circuit breakers" claim. Minor drift; noted for the
  hardening estimate.
- **Discovery tooling already exists.** `scripts/discover-jurisdictions.ts` finds Accela
  portal URLs for a target list; `scripts/verify-selectors.ts` validates selectors. The
  target list already enumerates the Atlanta-metro expansion set (Cobb, DeKalb, Sandy
  Springs, Brookhaven, Decatur, Marietta, Alpharetta, Roswell, Johns Creek, Dunwoody,
  Smyrna, Kennesaw, Peachtree City, Rockdale, Henry, Clayton, Douglas, Newton). This is the
  cheapest lever in the whole plan and it's already half-built.
- **Schema enum names the next jurisdictions.** `jurisdictionSchema` =
  `atlanta | gwinnett | dekalb | fulton | cobb`. DeKalb/Fulton/Cobb are the intended next
  three (attributed to "D3", which *does* exist).

> **Headline:** The data-*collection* layer (scrapers, REAPI, cache schema) is real and
> partly live. The data-*consumption* layer (the agent loop that would turn richer data
> into a better report) does not run yet. **Per-report consumption improvements have no
> consumer.** The highest-leverage data work right now is **scraper breadth** (which pays
> off in the live legacy path immediately) and **PR6→PR7** (which lights up the new path) —
> not deepening per-property collection for a pipeline that throws on every step.

---

## 2. Phase 1 — point-of-transaction $29 report (the priority)

Phase 1 wins on **breadth**: being usable in more jurisdictions, not richer in any one.
Everything below is ordered by that principle.

### 2.1 Geographic breadth — the next 10–15 jurisdictions

**Current scope: Atlanta + Gwinnett (verified).** The addressable-transaction logic for
what's next is simple: residential transaction volume concentrates in the Atlanta metro
core counties, and the cheapest scrapers are the ones that reuse the existing Accela
config pattern in `jurisdictions.ts`. So the priority list is sorted by **(transaction
volume) × (1 / build cost)**, with build cost driven almost entirely by *"is it Accela?"*

**Cost model for adding a jurisdiction:**

| Build type | What it takes | Engineer-days each | External $ |
|---|---|---|---|
| **Accela, reuses `jurisdictions.ts` pattern** | Discover portal URL (`discover-jurisdictions.ts`), map result-table columns, set quadrant/date flags, verify selectors (`verify-selectors.ts`), add zip→jurisdiction routing in `detectJurisdiction`, smoke-test on 3–5 known addresses | **1–3 days** | $0 (public portal) |
| **Non-Accela, known platform** (Tyler EnerGov/CSS, CitizenServe, eTRAKiT, OpenGov) | New scraper module following the `scraper.ts` shape but new selectors/flow; one module amortizes across all jurisdictions on that platform | **1–3 weeks** (first on a platform); 2–4 days each subsequent | $0–low |
| **Bespoke/county portal, no standard platform** | Custom scraper, possibly no stable DOM, may need PDF/record-request fallback | **2–4 weeks**, *unestimated until inspected* | $0–? |

> **Portal-type classification is a discovery spike, not a guess.** I will not assert which
> vendor each county uses — that's exactly what `discover-jurisdictions.ts` exists to
> resolve, and asserting it from memory would be phantom authority. The table below gives
> my **prior** (likely-Accela vs. likely-not) and the action is *run the discovery script
> first.* Budget **1 engineer-week** for a discovery + classification spike across the full
> metro list before committing to per-jurisdiction estimates.

**Prioritized list (run discovery to confirm portal type before building each):**

| Rank | Jurisdiction | Why (addressable transactions) | Portal prior | Est. build |
|---|---|---|---|---|
| 1 | **DeKalb County** | 2nd-densest metro county; already in `jurisdictionSchema` enum; huge investor/flip volume in-town east | Verify (likely **not** Accela) | 1–3d if Accela; 1–2wk if not |
| 2 | **Fulton County (unincorporated) + City of Atlanta gaps** | Largest county; complements existing Atlanta coverage; in enum | Verify | 1–3d if Accela |
| 3 | **Cobb County** | High-volume NW metro; in enum | Verify | 1–3d if Accela |
| 4 | **Sandy Springs** | Affluent, high turnover; carved out of Fulton with own permitting | In discovery list | 1–3d if Accela |
| 5 | **Brookhaven** | DeKalb high-turnover submarket | In discovery list | 1–3d if Accela |
| 6 | **Decatur** | Dense, high investor activity | In discovery list | 1–3d if Accela |
| 7 | **Marietta** | Cobb seat, own portal | In discovery list | 1–3d if Accela |
| 8 | **Alpharetta** | North Fulton, high value | In discovery list | 1–3d if Accela |
| 9 | **Roswell** | North Fulton, high value | In discovery list | 1–3d if Accela |
| 10 | **Johns Creek** | North Fulton | In discovery list | 1–3d if Accela |
| 11 | **Dunwoody** | DeKalb affluent | In discovery list | 1–3d if Accela |
| 12 | **Smyrna / Kennesaw** | Cobb volume submarkets | In discovery list | 1–3d each if Accela |
| 13 | **Henry / Clayton / Douglas / Rockdale / Newton** | Outer-ring flip/BRRRR volume | In discovery list | 1–3d each if Accela |

**Total Phase-1 breadth cost (realistic band):**

- **Discovery + classification spike:** 1 engineer-week, $0.
- **If most of the metro is Accela** (the optimistic-but-plausible case, given the discovery
  script's design assumption): the 13 ranked items at ~2 days each ≈ **5–6 engineer-weeks**,
  $0 external.
- **If 3–4 are non-Accela** (realistic): add **2–4 engineer-weeks** for the first scraper
  module on each new platform. **Total band: 8–12 engineer-weeks.**

> **The Atlanta multi-module gap is a near-free win to fold in here.** Atlanta currently
> scrapes only Building permits; Electrical/Plumbing/Mechanical/Fire are commented out
> (`jurisdictions.ts:45`). Re-enabling them is **~2–3 engineer-days** and directly improves
> attestation coverage (electrical/plumbing/hvac are exactly the systems Phase 2 needs and
> the $29 report's red-flag logic needs). Do this **before** chasing new counties — it
> deepens the two jurisdictions we already have, and it's the prerequisite for honest
> per-system red flags. The reason it was disabled ("re-enable after retry logic") is now
> partly satisfied (retry exists).

### 2.2 Minimum viable dataset for the $29 report

The report needs exactly this much to be underwriting-grade. Everything past it is
optimization — labeled as such.

| Field group | Specific fields | Source | Status today | Cost to secure |
|---|---|---|---|---|
| **Parcel identity** | parcel/APN, normalized address, jurisdiction | Google Places (normalize) + scraper/REAPI | Stub (PR6) | In PR6 scope |
| **Permit history** | record #, type, description, status, filed/issued/finaled dates, contractor name+license, valuation | Accela scrape (`scraper.ts` → `permitRecordSchema`) | **Real** (Building only) | Multi-module: 2–3d |
| **Property facts** | year built, sqft, beds/baths, property type, room count | REAPI (`property-data.ts`) | **Real** | $0.30/report |
| **Assessor / value** | assessed value, last sale price/date, owner, owner-occupied | REAPI | **Real** | included above |
| **Code violations** | violation id, date, status, fines | `get_code_violations` tool | **Stub** — source unidentified | *unestimated — needs spike* |

**MVP sufficiency verdict:** permit history (multi-module) + REAPI property/assessor +
parcel resolution is **sufficient** for the $29 report. The single genuine gap is **code
violations**: the schema exists but there is no identified source and no scraper. Most
metro jurisdictions expose code-enforcement cases on a *different* portal than building
permits. I recommend treating code violations as **post-MVP optimization, not MVP-minimum**
— surface "code violation data not collected for this jurisdiction" as an honest caveat
rather than blocking the report. Building a real code-violation collector is a
**1–2 engineer-week** spike per platform; defer it.

> **`get_permit_document` is the expensive optimization to defer.** Pulling and OCR-ing
> individual permit PDFs (`get_permit_document`) is selective and costly (Playwright
> download + text extraction, possibly LLM OCR). The MVP report can stand on the permit
> *index* data the results-table scrape already yields. Wire the tool, but gate it behind
> the depth-decision step (Step 6) so it fires only when analysis demands it. **Don't fetch
> documents by default** — it blows both the latency and cost budgets.

### 2.3 Caching for unit economics

The cache is the entire unit-economics story. `properties` / `permits_v2` are
property-keyed with a 30-day TTL, so the second-and-later viewers of a hot address pay
near-zero marginal data cost.

**Per-report marginal data cost by cache state:**

| Scenario | REAPI | Scrape compute | Total marginal data $ | Notes |
|---|---|---|---|---|
| **Cache miss** (cold property) | $0.30 | Playwright run (~20–40s compute) | **~$0.30 + compute** | Full collection |
| **Cache hit** (within 30-day TTL) | $0 | $0 | **~$0** | Read `properties`/`permits_v2` |
| **Partial hit** (property cached, stale permits) | $0 | re-scrape only | **~compute only** | Rare; TTL is per-row |

**Cache-hit-rate targets and how to measure:**

- **Measure** via `report_events` — emit a `cache_lookup` event with `event_type:
  cache_hit | cache_miss` and the `property_id`. Axiom already ingests structured events
  (CLAUDE.md logging contract). Hit rate = `cache_hit / (cache_hit + cache_miss)` over a
  rolling window. **Cost: ~1 engineer-day** to add the event + an Axiom dashboard.
- **Targets:** At launch, expect **<10%** hit rate (sparse traffic, addresses rarely
  repeat). The lever that *raises* it is geographic concentration, not volume alone —
  inspector/agent channels concentrate repeat lookups on hot submarkets. **Realistic 12-
  month target: 25–40%** in active metros. Don't over-model this; at $0.30 REAPI the
  absolute savings are modest until volume is real.
- **Unit economics check:** Even at **0% cache hit**, marginal data cost (~$0.30 REAPI +
  near-zero scrape $) is comfortably inside the $2.00/report ceiling — the ceiling is
  dominated by the **LLM** spend (Sonnet+Opus), not data. **Conclusion: the cache is a
  latency and scraper-load lever first, a dollar lever second.** Its biggest payoff is
  avoiding redundant Accela hits (which protects against throttling) — see §2.4.

> Do **not** add `user_id` to `properties`/`permits_v2`. The whole shared-cache model
> depends on the property-level key. (Confirmed still holds in migration 019.)

### 2.4 Latency — the 90-second synchronous budget

Per the agent loop's latency table, data collection lives in Step 4 (`gather`, 20s budget)
plus normalize/parcel (5s each). The threat to the budget is **Accela under throttling**.

| Source | Typical latency | Budget risk | Fallback |
|---|---|---|---|
| Google Places (normalize) | <1s | None | Cached parcel |
| REAPI PropertyDetail | <8s (8s abort in code, `property-data.ts:42`) | Low | Returns `null`, never blocks (already coded) |
| **Accela Playwright scrape** | **20–40s cold, worse under throttle** | **High** | **Cache hit, or cached-data-with-caveat — never fail the job** |

**Rule, already partly enforced:** on scrape timeout or Accela outage, the report is
produced from whatever cached/partial data exists with an explicit caveat
("permit data unavailable from City of Atlanta portal at report time; based on cached data
as of <date>"). `property-data.ts` already does this for REAPI; `scraper.ts` has retry +
fallbacks but **the "degrade to cache + caveat instead of failing" path must be enforced at
the `gather` step** when it's built (PR9+). **Cost: ~2 engineer-days** to wire the
degrade-gracefully contract into `gather`, *but it has no consumer until the agent loop
runs* — so it's PR9-era work, not now.

The cache (§2.3) is also the **latency** lever: a hot-property hit collapses Step 4 from
~30s to ~50ms. This is the strongest argument for cache investment — not the $0.30.

### 2.5 Contractor data hygiene — beat BuildFax's weak spots

BuildFax's known weaknesses: owner-builder permits aggregated as if they were a
contractor, and opaque "popularity" ratings with no provenance. PermitCheck can be
structurally better with a **normalized contractor record** keyed on license.

The schema is already mostly there (`contractorRecordSchema`: `license_number`,
`business_name`, `license_status` enum, `expiration_date`, `disciplinary_actions[]`,
`complaint_count`). What's needed is the **normalization + license-status enrichment** the
stub doesn't do:

1. **Normalize names → canonical contractor.** Scrape returns free-text `contractor_name`.
   Normalize (uppercase, strip suffixes, collapse DBA variants) and **explicitly tag
   owner-builder / "homeowner" permits as `business_name: null, owner_builder: true`** so
   they are *never* aggregated into a contractor's record. This is the single highest-value
   anti-BuildFax move. **Cost: ~3 engineer-days** for the normalizer + an `owner_builder`
   flag (a schema addition → **ask Cameron**, per the schema-change autonomy rule).
2. **License-status enrichment** against the **GA Secretary of State / state licensing
   board** lookup. This is a *new deterministic data source*, not in the repo today.
   **Cost: 1–2 engineer-weeks** for the GA construction-licensing scraper/API; *unestimated
   external $ — needs spike* (some state boards are free HTML, some charge). Defer past
   first jurisdiction-breadth wins; it's an accuracy optimization, not MVP-minimum.

> **No LLM in this path.** Contractor normalization is deterministic string work + a lookup.
> If a future design wants an LLM to fuzzy-match contractor identities, that's an
> agent-boundary change — flag it in the PR.

**Cross-jurisdiction normalization cost:** each new jurisdiction's permit vocabulary and
name formatting differs slightly. Budget **~0.5 engineer-day per jurisdiction** for
contractor-name normalization tuning on top of the base scraper cost.

### 2.6 Structured red flags with severity — the data-layer requirement

The flagship inference — *"unpermitted basement finish: assessor sqft exceeds permitted
sqft"* — is purely a **data co-presence** requirement. The data layer's job is to make two
comparable numbers present at the same time:

| Red flag | Source A | Source B | Comparison |
|---|---|---|---|
| Unpermitted square footage | REAPI `livingSquareFeet` (current) | Sum of permitted-sqft from finaled additions (Accela) | `compare_footprint_to_permits` (schema exists: `delta_square_feet`, `delta_percent`) |
| Unpermitted system work | Seller representation / listing (post-MVP) | Permit attestation per system | `system_attestation_profile` (PR9) |
| Open/expired permit | Permit `status` + `finaled_date` | — | `attestation_status` derivation |
| Unlicensed contractor | `contractor_license` from permit | State license lookup (§2.5) | License-status join |

**Data-layer obligation:** for footprint mismatch, **both** current sqft (REAPI — already
collected) **and** permitted sqft (requires parsing valuation/sqft from permit records —
*not reliably in the results-table scrape today*) must be co-present and comparable. The
gap is **permitted-sqft extraction**: the Atlanta results table doesn't expose it
(`columnMap` has no sqft column), so this likely requires `get_permit_document` (the
expensive PDF path) for the additions only. **Cost: folded into the `get_permit_document`
spike; ~1 engineer-week** to make footprint comparison reliable, and it's PR9-era.
For MVP, the cheaper proxy is **permit *presence*** ("addition permits on record: 0; home
has finished basement per assessor → possible unpermitted finish") which needs no document
fetch. Recommend shipping the presence-proxy version first.

---

## 3. Phase 2 — carrier dataset (design-for, do not build-for)

Phase 2 reuses the same engine. The only Phase-2 work justified *now* is preserving and
reliably populating the attestation surface during Phase-1 scraping — because doing it
later means a full backfill. Everything else is requirements + cost bands, no architecture.

### 3.1 Per-system attestation — the one cheap, high-leverage prep

`system_attestation_profile` + per-permit `attestation_status` is the carrier wedge against
BuildFax (per-system granularity vs. BuildFax's coarser signal). The schema is *reserved*
but not *implemented* (see §1.1 #5). The leverage:

- **Capturing the raw fields needed to derive attestation during the Phase-1 scrape costs
  ~nothing extra.** `attestation_status` derives entirely from data the scraper *already*
  pulls or should pull: permit `status`, `finaled_date`, `expiration_date`. The only
  addition is making sure the multi-module scrape (§2.1) captures **finaled/expiration
  dates per permit** — Atlanta's results table currently exposes neither
  (`columnMap.issuedDate: -1`). Getting issued/finaled dates reliably may need the permit
  detail page, not just the index row.
- **Recommendation:** when building the multi-module Atlanta scrape and each new
  jurisdiction, **capture per-permit status + dates into `permits_v2` even though the
  $29 report barely uses them.** This is the "cheap to do now, expensive to backfill" case
  the default rule (§5) is built for. **Marginal cost: ~1 extra engineer-day per
  jurisdiction** to capture and store the date/status fields. **Backfill cost if skipped:
  re-scrape every cached property — weeks, plus Accela load.** Do it now.
- The **derivation** of `attestation_status` / `system_category` from those raw fields is
  an *analysis-step* (LLM, PR9) concern, not a collection concern. Don't build it now; just
  don't lose the inputs.

### 3.2 Carrier geographies — note, don't build

Florida specialty, coastal Carolinas, California wildfire, Texas wind belts are
**structurally more fragmented** than Georgia (more independent municipal portals, fewer
shared Accela tenancies, more bespoke county systems). **Cost band to enter, per state:
expect 2–4× the Georgia per-jurisdiction cost** because fewer jurisdictions share a
platform. **Do not build for it now.** Noted only so the Phase-1 scraper engine isn't
accidentally hardcoded to Accela in a way that makes the eventual non-Accela work harder
(it isn't today — `scraper.ts` is Accela-specific but `jurisdictions.ts` is a clean config
seam; keep that seam).

### 3.3 Phase-2 future requirements (cost bands only)

| Requirement | What it is | Rough cost band | Do now? |
|---|---|---|---|
| **Historical depth (25–50yr)** | Lookback beyond the default 25yr (`searchPermitsInputSchema` already allows up to 100) | Mostly a scrape-parameter + Accela pagination cost; **2–4 engineer-weeks** to handle deep pagination + older-record formats reliably | No |
| **Bulk processing (10K–500K properties/job)** | Batch dataset generation for carriers | **New pipeline**, 6–12 engineer-weeks; do **not** spec in detail now | No |
| **Point-in-time snapshots** | Carriers underwrite against bind-date state, not current | Schema + storage for temporal versions of `properties`/`permits_v2`; **4–8 engineer-weeks** | No |

> **Discipline check:** if I find myself designing the bulk pipeline or snapshot storage in
> detail, that's Phase-1 budget spent on a 12–36-month horizon. Stop at requirements + bands.

---

## 4. Shared infrastructure — invest here first (pays off in both phases)

These four investments serve Phase 1 *and* Phase 2, so they're the best-leveraged spend.

| Investment | Why it's shared | Cost | Priority |
|---|---|---|---|
| **Audience-agnostic structured output** | Same analysis JSON renders for investor/agent/inspector/carrier via different Step-7 prompts (the explicit rule in `PR9_SCOPE.md`). Bake zero audience assumptions into collection or analysis. | $0 marginal — it's a *discipline*, enforced by the PR9 CI grep for imperative language. Just don't violate it. | Continuous |
| **Per-property cache** | Unit economics (Phase 1) + the substrate a bulk/snapshot pipeline reads from (Phase 2) | Already built (019). Add cache-hit telemetry: **~1 engineer-day** | Now |
| **Contractor normalization** | Phase-1 hygiene (§2.5) + Phase-2 carrier signal (contractor quality as risk input) | ~3 engineer-days base + 0.5d/jurisdiction (§2.5) | After breadth #1–3 |
| **Cost observability (Axiom)** | Enforces the $2 ceiling (Phase 1) and prices the carrier dataset (Phase 2). Required fields already specified in CLAUDE.md (`report_id, step_name, event_type, duration_ms`); add `cost_usd` + `cache_hit`. | **~2 engineer-days** for a cost-per-report + cache-hit dashboard | Now |

**Total shared-infra near-term: ~1 engineer-week.** Cheapest, highest-leverage money in
the plan. Do it alongside scraper breadth.

---

## 5. Where the phases conflict — and the default

| Dimension | Phase 1 wants | Phase 2 wants | **Default (this doc)** |
|---|---|---|---|
| **Geography** | Southeast / Atlanta metro | FL / Carolinas / CA / TX | **Phase 1.** Build Atlanta metro breadth. Don't touch carrier geos. |
| **Latency** | 90s synchronous | 5–10s per-quote API *and* hours for bulk | **Phase 1.** Optimize for the 90s sync path. The cache + degrade-to-caveat rule already moves toward a fast path; bulk is a separate future pipeline. |
| **Freshness** | Current state (30-day TTL) | Point-in-time historical for claim validation | **Phase 1.** Keep current-state cache. **But** never *delete* superseded permit rows — soft-supersede so a future snapshot layer can reconstruct history cheaply (near-free to honor now). |

**Default rule:** Phase 1 wins near-term **unless** a Phase-2 need is structurally cheaper
to satisfy during Phase-1 work than to backfill later. The qualifying "do it now" cases,
collected:

1. **Capture per-permit `status`, `finaled_date`, `expiration_date` during every scrape**
   (§3.1) — ~1 day/jurisdiction now vs. full re-scrape backfill later. **Do now.**
2. **Re-enable Atlanta's electrical/plumbing/mechanical modules** (§2.1) — needed for
   Phase-1 red flags *and* Phase-2 per-system attestation. ~2–3 days. **Do now.**
3. **Don't hard-delete superseded permit/property rows** (§5 freshness) — soft-supersede;
   ~0 extra cost, preserves the option of point-in-time snapshots. **Do now.**
4. **Keep the `jurisdictions.ts` config seam clean** so non-Accela / out-of-state engines
   slot in later — already true; just don't regress it. **Maintain.**

Everything else Phase-2 waits.

---

## 6. Blockers and resource gaps

An honest accounting of what stands between this strategy and shipped data.

### 6.1 The staging blocker — downgraded from "hard stop" to "absorbed risk"

Contrary to the inherited roadmap, the migration/staging chain has **cleared in practice**
(§1.2): migration 019 is on prod, PR5 is merged, and **D33** explicitly authorizes flipping
flags and applying migrations **directly on prod** (reviewed line-by-line) until a staging
environment exists. Staging still doesn't exist — **D26** ties its provisioning to the
first non-Cameron customer / litigation settlement.

What this means concretely:

- **Scraper-breadth work can proceed in parallel right now.** It touches
  `lib/accela/**` config + scraper code, not migrations or the prod DB. It also improves the
  **live legacy path** (`summary.ts`) immediately, before the agent loop exists. **This is
  the recommended next work.**
- **Per-report data-*consumption* improvements still have no consumer.** The agent loop
  (PR6 → PR7 → PR9+) doesn't run. Any work to feed richer data into the report is premature
  until **PR6** (deterministic normalize+parcel — now unblocked and ready) and **PR7** (eval
  harness) land.
- **Residual risk:** applying further schema changes prod-direct without staging is the
  standing hazard D25/D33 flag. Any *new* migration this strategy implies — e.g., an
  `owner_builder` column (§2.5) or capturing extra permit columns in `permits_v2` (§3.1) —
  inherits that risk and **requires Cameron sign-off** (schema-change autonomy rule). Prefer
  storing new derived fields in the existing `report_json`/JSONB surface where possible to
  avoid net-new migrations.

### 6.2 Accela fragility — the load-bearing single point of failure

HTML scraping a throttling municipal portal is the foundation of the entire data layer.

- **Risk:** Atlanta's Accela portal throttles and times out (CLAUDE.md + the disabled
  multi-modules are direct evidence). A bad Accela day degrades *every* report in that
  jurisdiction simultaneously. Mitigation today is **partial**: retry (2 attempts, fixed 8s
  delay — *not* exponential), search fallbacks (street-name, ±1 number), and the cache.
  There is **no circuit breaker** despite the doc claiming one.
- **Mitigations, costed:**
  - Make retry genuinely exponential + add a per-jurisdiction circuit breaker (skip
    straight to cache+caveat when Accela is failing): **~3 engineer-days.**
  - The cache (§2.3) is the real shield — every hit is one fewer portal request.
- **Accela Construct API as hardening** — see §6.3.

### 6.3 Playwright scraping vs. Accela Construct API — an open question, not a decision

`ACCELA_APP_ID/SECRET` exist in env but are unused. Whether to switch from scraping to the
official Accela API is **genuinely open** and should be decided deliberately:

| | Playwright scraping (today) | Accela Construct API |
|---|---|---|
| **External $** | $0 | Per-jurisdiction agency enablement; **pricing opaque/varies, often gated by agency agreement — *unestimated, needs spike*** |
| **Reliability** | Fragile (DOM changes, throttling) | Far more stable, structured JSON |
| **Latency** | 20–40s+ | Seconds |
| **Coverage** | Any public Citizen Access portal | **Only agencies that enable API access** — many don't, which can *reduce* breadth |
| **Build cost** | Reuses `scraper.ts` | New API client, OAuth (`client_credentials`), per-agency onboarding: **1–2 engineer-weeks** |

**Recommendation:** keep scraping as the breadth engine (it works on *any* portal without
agency cooperation, which is exactly Phase 1's breadth goal), and **spike the Accela API
only for Atlanta** as reliability hardening for the highest-volume jurisdiction. Don't
make it a precondition for breadth. **Decision owner: Cameron** (touches external
dependency + cost). Frame it as: *scrape for breadth, API for depth where volume justifies.*

### 6.4 Eval gap — no way to verify a new scraper is correct

There is **no `/evals/` harness and no golden set** (PR7, not started; blocked on PR6 +
Cameron authoring the Greenwich fixture). Consequence: **every new jurisdiction scraper
this strategy recommends ships with no automated correctness check.** A scraper that
silently returns wrong permits is worse than no scraper — it produces confidently wrong
$29 reports.

- **Dependency:** scraper-breadth quality is gated on the eval harness (PR7) and the
  Greenwich fixture (Cameron-authored, cannot be delegated — D16).
- **Interim mitigation:** `scripts/verify-selectors.ts` exists — extend it into a
  per-jurisdiction **smoke test** (known address → expected permit count/known record #)
  so breadth work isn't flying completely blind before PR7. **Cost: ~2 engineer-days** for a
  fixture-per-jurisdiction smoke harness; this is *not* the full eval gate but catches gross
  scraper breakage.
- **Recommendation:** treat the PR7 eval harness + Greenwich fixture as a **prerequisite for
  trusting breadth at scale**, and ask Cameron to prioritize authoring the Greenwich fixture
  — it's on the critical path for *both* the agent loop and scraper-correctness confidence.

### 6.5 Single-maintainer reality — does the plan fit the cadence?

Total Phase-1 data-collection effort implied by this document:

| Workstream | Engineer-weeks |
|---|---|
| Discovery + classification spike (§2.1) | 1 |
| Atlanta multi-module re-enable (§2.1) | ~0.5 |
| Jurisdiction breadth, 13 targets (§2.1) | 5–6 (all Accela) → 8–12 (mixed) |
| Shared infra: cache telemetry + cost dashboard (§4) | ~1 |
| Contractor normalization base + license lookup (§2.5) | ~2.5 |
| Scraper hardening: exp. backoff + circuit breaker (§6.2) | ~0.6 |
| Interim smoke-test harness (§6.4) | ~0.4 |
| Per-permit date/status capture for attestation (§3.1) | ~1 (spread across breadth) |
| **Phase-1 total** | **~12–18 engineer-weeks** |

This is **3–4.5 months** of focused solo-plus-AI work. That **exceeds a realistic solo
cadence** if attempted as one push, especially alongside the *separate* critical-path work
of PR6 → PR7 → PR9+ (the agent loop itself, which this document does not cost).

**Sequencing recommendation given the constraint — what should come first:**

1. **Discovery spike + Atlanta multi-module + DeKalb/Fulton/Cobb** (the enum-named three).
   ~3–4 weeks. Improves the **live** product immediately. *Highest ROI, lowest risk.*
2. **Shared infra** (cache telemetry, cost dashboard). ~1 week. Cheap, compounding.
3. **PR6 (deterministic steps) + Cameron's Greenwich fixture → PR7 (eval harness).** This is
   the gate that makes *everything downstream* trustworthy and gives the agent loop a
   consumer. Prioritize ahead of deepening per-property collection.
4. **Remaining metro breadth + contractor enrichment**, paced behind the eval gate so new
   scrapers are verified, not assumed.
5. **Defer:** code violations, permit-document OCR, Accela API switch (spike Atlanta only),
   and all Phase-2 architecture.

> **Bottom line:** The data-collection question is **partly premature**. Per-report
> *consumption* improvements have no consumer until the agent loop runs (PR6→PR7→PR9+).
> The work that is *not* premature and should start now is **scraper breadth** (it improves
> the live legacy product and is the genuine Phase-1 moat) and the **cheap Phase-2 hedges**
> (capture attestation inputs during scraping, don't hard-delete superseded rows). Unblock
> the agent path by landing PR6 and getting Cameron's Greenwich fixture authored; build
> breadth in parallel; spend Phase-2 budget only on the near-free hedges named in §5.

---

*This is a strategy proposal, not a ratified plan. Schema changes it implies
(`owner_builder` flag, extra `permits_v2` columns) require Cameron sign-off per the autonomy
rules in CLAUDE.md. The D29/D30 citation defect (§1.3) and the stale `PR_ROADMAP.md` (§1.2)
should each be fixed in their own `docs:` PRs.*
</content>
</invoke>
