# Data Collection Strategy — PermitCheck

**Status:** Draft for review. **Owner:** Cameron Wiley. **Author:** agent (claude/georgia-permit-ingestion).
**Date:** 2026-06-03.

This is an analysis-and-recommendation document. **No code ships from it.** It feeds the post-MVP roadmap and the (gated) Market B preparation work.

> **Framing note — read first.** This document treats **Market A (real-estate transaction participants) as the live priority** and **Market B (insurance-carrier data licensing) as gated optionality.** That framing is deliberate and is the *honest* state of the repo, not a re-litigation of strategy: the only decision on record about the carrier thesis is **D34, which is marked OPEN and gated on Cameron + counsel** (data-licensing / redistribution legal blockers). The task prompt, `docs/PR9_SCOPE.md`, and a comment in `src/lib/agent/schemas.ts` all reference decisions **D29 (carrier thesis), D30 (agent channel), and D37 (hard-market strategy) that do not exist in `DECISIONS.md`.** See §7. Market B work in this document is limited to *cheap, no-regret optionality* that does not commit engineering spend toward an unratified, legally-unscoped pivot.

---

## 1. Current-state audit

The task prompt assumes working multi-jurisdiction scrapers, a property cache with hit/miss instrumentation, and an agent loop that produces analytical reports. **The actual state diverges materially.** Surfaced explicitly, because the recommendations depend on it.

| Audit question | Reality (verified against code, 2026-06-03) |
|---|---|
| **Jurisdictions actively scraping** | **Two: Atlanta + Gwinnett**, via one Accela ACA portal scraper (`src/lib/accela/scraper.ts`, config in `jurisdictions.ts`). The schema enum (`schemas.ts:jurisdictionSchema`) lists `atlanta, gwinnett, dekalb, fulton, cobb` "per D3", but **dekalb/fulton/cobb are enum values with no scraper behind them.** |
| **Fields each scraper extracts → where** | `PermitRecord` = `recordNumber, type, status (Issued\|Finaled\|Expired\|Void\|In Review\|Unknown), filedDate, issuedDate, description, address, module, inspections`. **No contractor name, no valuation, no parcel_id, no finaled_date.** This is *narrower* than both `permits_v2` (has `contractor_name, contractor_license, valuation, finaled_date, expiration_date`) and `schemas.ts:permitRecordSchema`. Scraper output currently feeds the **legacy** `lookups`/`permits` path; the `permits_v2` write path (`search_permits` tool) is a stub. |
| **Property cache + hit/miss instrumentation** | Tables `properties` + `permits_v2` exist (migration `019`, applied to prod). **The cache read/write logic is `search_permits.ts`, which throws `not_implemented`.** The cache is **never exercised and has zero hit/miss instrumentation.** A separate, real module — `property-data.ts` — calls RealEstateAPI.com (REAPI) for property facts, but it belongs to the **legacy** path and is not wired to the `properties` cache. |
| **Agent loop end-to-end** | **No.** All 8 steps (`src/lib/agent/steps/*`) and all 4 tools (`search_permits`, `get_property_records`, `get_code_violations`, `compare_footprint_to_permits`) throw `not_implemented (PR3 scaffold)`. `USE_INNGEST_REPORTS` is `false`. **No property has ever been analyzed by the agent path.** |
| **Data sources beyond permits** | **Property records: REAPI** — real, legacy path (`year_built, sqft, assessed_value, owner_occupied, investor_owned`, etc.). **Contractor licenses: none** (not even extracted from permits). **Code violations: stub tool.** **Footprint comparison: stub tool.** `system_attestation_profile`: a Zod **schema/contract only** (`schemas.ts` + `PR9_SCOPE.md`) — never populated, because the analyze step is a stub. |

### What this means for the whole document

**The premise "optimize the data-collection architecture" is one phase early.** You cannot optimize a data layer that does not yet run end-to-end. The single highest-leverage data work right now is not breadth, freshness, or attestation coverage — it is **getting the loop to produce one real report against one Atlanta property** (PR6 deterministic steps → real tool implementations → PR9 analysis). Every recommendation below is therefore sequenced relative to that gate, not presented as if the engine already exists.

There is one genuinely-live revenue path — the **legacy `$9.99`(?) summary path** (`summary.ts`, `/api/lookup/*`, REAPI enrichment). It produces a basic permit summary, not the underwriting-grade report the two-market strategy assumes. It is usable today for **demand validation** (see §2) while the agent path is built.

---

## 2. Market A data-collection plan (0–12 months)

Market A's data priorities, in the order they actually unblock value:

### 2.0 Gate: make the loop produce one report (prerequisite to everything else)

Nothing in §2.1–2.5 returns value until the agent path runs. Realistic critical path (per `PR9_SCOPE.md` dependencies):

| Step | Work | Rough cost |
|---|---|---|
| PR6 | Deterministic steps 1+2 (normalize + parcel) real; flip `USE_INNGEST_REPORTS` | 1–2 eng-weeks |
| Tools | `search_permits` real (cache-read → scraper-fallthrough), `get_property_records` real (wrap existing REAPI) | 2–3 eng-weeks |
| PR9 | Analysis step real (populates `system_attestation_profile`) | 2–3 eng-weeks |
| PR10 | Report generation (Opus) | 1–2 eng-weeks |
| PR7 | Eval harness + Greenwich fixture (the merge gate) | 1–2 eng-weeks + Cameron fixture authoring |

**~7–12 eng-weeks to first defensible report.** Until this lands, "data collection optimization" is theoretical. This is the honest top of the roadmap.

### 2.1 Geographic breadth — but tiered by extraction cost

Market A wins on coverage breadth. But "add 10 Southeast jurisdictions" is not one cost — it is three, and the repo's config-driven Accela pattern only makes the cheap tier cheap.

| Tier | Source type | Effort/jurisdiction | Notes |
|---|---|---|---|
| **T1 — Accela ACA clone** | Same `aca-prod.accela.com` portal, config row in `jurisdictions.ts` + selector verification | **0.5–1.5 eng-weeks** | The Gwinnett pattern. DeKalb, Fulton, Cobb are *likely* here (verify portal). Cheapest coverage you will ever buy. |
| **T2 — Esri GIS FeatureServer** | County open-data `/query` endpoint (public, paginated) | **1–3 eng-weeks** | Per `scripts/discover-gis-endpoints.ts`. Cheaper and more robust than scraping where available; many GA/NC/FL counties publish parcels and some permits. **No anti-bot fight.** Field-name normalization is the work. |
| **T3 — New vendor / Tyler EnerGov / custom portal** | Bespoke scraper or headless-browser adapter | **3–6 eng-weeks** | Tyler EnerGov / Citizen Access portals, custom municipal sites. This is where Florida MSAs and many target metros actually live. Expensive, brittle, ongoing maintenance. |

**Recommendation:** Exhaust T1 (finish the GA-metro set the schema already promises) before any out-of-state expansion. Use T2 (GIS) as the default for new geographies wherever a FeatureServer exists; fall back to T3 only when a target metro has no API and the demand justifies it. **Do not enumerate a jurisdiction in `jurisdictionSchema` until a scraper exists behind it** — the current dekalb/fulton/cobb enum values are a trap (they imply coverage that isn't there).

Detailed ordered list in §5.

### 2.2 Permit data + property records — close the field gap first

The scraper extracts fewer fields than the schema and the analysis layer need. Before breadth, **widen depth-per-record to the schema contract** for the two jurisdictions you already have:

- **Extract contractor name + license** from Accela detail pages (currently dropped). *Prerequisite for §2.3 and for any contractor-quality red flag.* ~1–2 eng-weeks (detail-page fetch is the cost; `inspections` already proves the detail-fetch pattern exists).
- **Extract `finaled_date`, `expiration_date`, valuation** where the portal exposes them. These directly feed `attestation_status` derivation (PR9 rules: `finaled` requires non-null `finaled_date`). ~1 eng-week.
- **Property facts** are already covered by REAPI (`property-data.ts`) — wire it into `get_property_records` rather than rebuild. ~0.5 eng-week.

### 2.3 Contractor data hygiene — honest reframe

The prompt frames this as "clean up owner-builder aggregation, add license status." **The repo is a step behind that:** contractor data isn't dirty, it's *absent* — the scraper doesn't extract it at all. So the plan is:

1. **Extract** contractor name + license (§2.2). *Without this, there is nothing to clean.*
2. **Normalize** owner-builder: collapse "OWNER", "OWNER/BUILDER", "SELF", "HOMEOWNER" to a single `owner_builder` flag rather than treating them as distinct contractors. ~0.5 eng-week.
3. **License status / disciplinary actions:** requires a *new external source* (GA Secretary of State / licensing board lookup). This is a T3-equivalent integration, **~2–4 eng-weeks**, and is an optimization, not MVP. Defer until contractor extraction is live and a user actually asks for license status.

Avoid BuildFax's "popularity rating" failure mode by **not** computing decorative contractor stats — surface structured facts (name, license, status, permit count on this property) and let the analysis layer reason over them.

### 2.4 Cache strategy — you can't tune what you don't measure

The cache has no instrumentation, so any TTL recommendation today is a guess. Sequence:

1. **Instrument first.** Emit `cache_hit` / `cache_miss` `report_events` with `jurisdiction` and `age_at_hit` when `search_permits` is implemented. ~0.5 eng-week, and it's the precondition for every other cache decision. **Highest-priority cache work.**
2. **Default TTL: 30 days** (already the documented `properties` design), justified by Accela portals updating in near-real-time but residential permit *velocity* per property being low.
3. **Jurisdiction-dependent TTL once data exists:** GIS-sourced jurisdictions inherit their upstream refresh lag (nightly–weekly, sometimes multi-week) — there's no value in a 1-day TTL on data the county refreshes weekly. Set GIS TTL ≥ the source's refresh interval.
4. **Pre-warming:** defer. Pre-warming high-traffic zips is only justified once instrumentation shows (a) real repeat-query concentration and (b) cache misses inside the latency budget. Pre-warming before you have traffic data spends compute on properties nobody requests — the exact anti-pattern the per-property cache exists to avoid.

### 2.5 Latency + cost

No measured numbers exist (loop doesn't run). Known risk points and targets:

- **Latency risk:** Step 4 (`gather`, 20s budget) dispatches scrapers; Accela "throttles and times out regularly" (CLAUDE.md). Enforce per-tool timeouts, `Promise.all` parallel dispatch (already specified), and **cache-first** so cache hits never touch the scraper. The 90s budget is at risk almost entirely in the scrape, not the LLM calls.
- **Cost targets (from SPEC/CLAUDE):** LLM ≤ **$2.00/report**; data-API (REAPI) ~$0.10–0.50/lookup; **cache-hit rate is the lever** that makes a $29 price work at 85%+ margin. Target ≥60% hit rate once multi-user traffic exists in a jurisdiction; measure before committing.

---

## 3. Market B preparation — gated optionality only (per D34)

**Constraint:** Market B is not a funded workstream. D34 is OPEN and gated on Cameron + counsel for the data-licensing/redistribution legal question. Therefore Market B "preparation" here is restricted to **moves that cost ~zero, are good for Market A anyway, and merely avoid foreclosing Market B.** Anything requiring Market-B-specific engineering investment is explicitly *out of scope until D34 is ratified.*

### 3.1 Per-permit attestation status — already preserved, nothing to build now

The `system_attestation_profile` / `attestation_status` surface is **already locked into the schema** (`schemas.ts`, `PR9_SCOPE.md`) and is *consumed by the Market A investor analysis anyway* (unpermitted-work / expired-permit red flags need it). So:

- **No Market-B-specific work required.** Implementing PR9 for Market A *is* the attestation work.
- **Honest coverage caveat:** attestation can only be derived where the scraper extracts `status` + `finaled_date`. Accela jurisdictions expose status (the enum maps cleanly: Finaled→`finaled`, Expired→`expired_unfinaled`, Void→`void`, Issued→`issued_open`). **GIS-sourced jurisdictions frequently do *not* expose final-inspection status** — which means the Market B wedge "breaks" exactly in the cheap-to-cover T2 geographies. Document per-jurisdiction attestation-derivability as scrapers are added (a column in the future fragmentation audit). This is a *finding*, not a workstream.

### 3.2 Historical depth — record what you can, don't backfill

- Default lookback is 25 years (`searchPermitsInputSchema.lookback_years.default(25)`), 50 for pre-1950 homes (SPEC §). Market A tolerates this.
- **Backfilling decades of history is a Market-B investment — do not do it now.** Record the *maximum achievable lookback per jurisdiction* as scrapers are built (cheap metadata), so the gap is known if/when D34 ratifies. No backfill spend pre-ratification.

### 3.3 Bulk processing — sketch only, build nothing

Market B's first use case (retrospective book analysis, 10K–500K properties) needs parallel dispatch + bulk output (Parquet/CSV). The architecture *can* support this without rebuild (Inngest fan-out, the per-property cache amortizes dramatically at bulk scale). **But:** building bulk infra now is over-investing in an unratified market. The no-regret move is purely architectural hygiene that Market A wants regardless:

- Keep the analysis **idempotent and property-keyed** (re-running a property is safe) — true today by design.
- Keep output as **structured JSON in `reports_v2.report_json`** (audience-agnostic, per PR9 rule) — true today.

That's it. A bulk dispatcher, rate-limit ceiling, and Parquet exporter are **D34-gated**, est. 4–8 eng-weeks *when/if* greenlit.

### 3.4 Point-in-time snapshots — the one cheap decision worth making now

Market B retrospective analysis needs *point-in-time* permit state ("as of bind date"), which Market A never needs. The cheap, no-regret hedge: **never hard-delete `permits_v2` rows; treat scrapes as append/upsert with a `scraped_at` timestamp** (the column exists). Don't build versioning machinery — just adopt a **"permits are append-only, never destructively overwritten"** discipline now. Full point-in-time reconstruction is a D34-gated build; the *option* to do it later costs one operational rule today.

---

## 4. Shared infrastructure (both markets benefit)

These are unambiguously worth building for Market A and happen to serve Market B — the genuine overlap.

| Item | State | Recommendation |
|---|---|---|
| **Structured output schema** (`system_attestation_profile`) | Schema exists; never populated | Load-bearing for both. Implement via PR9 for Market A. Keep audience-agnostic (PR9 §"Multi-audience reuse"). |
| **Property cache** (`properties`/`permits_v2`) | Tables on prod; logic stubbed | Implement read/write in `search_permits` (§2.0). TTL logic serves both (per-report cost / future per-quote latency). |
| **Contractor normalization** | Not extracted | Pure shared value — extract (§2.2) then normalize (§2.3). |
| **Cost/latency observability** | None (loop doesn't run) | Emit `duration_ms`, LLM cost, `cache_hit/miss` per `report_events`. Precondition for tuning either market. ~1 eng-week. |

---

## 5. Geographic sequencing recommendation

Ordered next-10 list. Rationale weights **Market A near-term value** (the default winner per the prompt) and notes Market B relevance. Effort uses the §2.1 tiers. **All out-of-GA estimates are provisional** — `JURISDICTION_FRAGMENTATION_AUDIT.md` does not exist yet (see §7), so vendor/portal type per metro is unverified.

| # | Jurisdiction | Tier (est.) | Effort | Market A rationale | Market B relevance |
|---|---|---|---|---|---|
| 1 | **DeKalb County, GA** | T1 (verify) | 0.5–1.5 wk | Core Atlanta-metro; already enum'd; completes the metro | Low |
| 2 | **Fulton (unincorporated), GA** | T1 (verify) | 0.5–1.5 wk | Atlanta-metro; high transaction volume | Low |
| 3 | **Cobb County, GA** | T1/T2 | 1–2 wk | Atlanta-metro completion | Low |
| 4 | **Charlotte / Mecklenburg, NC** | T2/T3 | 2–4 wk | First out-of-state Market A metro; high investor activity | Coastal-Carolina adjacency (partial B) |
| 5 | **Nashville / Davidson, TN** | T2/T3 | 2–4 wk | Hot investor market; pure Market A | Low |
| 6 | **Tampa, FL (Hillsborough)** | T3 | 3–6 wk | Market A volume **and** shared with B | **High** (FL specialty) |
| 7 | **Orlando, FL (Orange)** | T3 | 3–6 wk | Market A volume; shared | **High** |
| 8 | **Jacksonville, FL (Duval)** | T2/T3 | 2–5 wk | Market A; consolidated city-county (less fragmented than S. FL) | **High** |
| 9 | **Raleigh / Wake, NC** | T2/T3 | 2–4 wk | Market A growth metro | Coastal-Carolina adjacency |
| 10 | **Greenville, SC** | T2/T3 | 2–5 wk | Southeast breadth | Coastal-Carolina adjacency |

**The A/B conflict, named and defaulted:** California wildfire zones are a **Market B priority with little near-term Market A pull** → **queued for post-MVP, post-D34. Market A wins the near-term sequence** (the prompt's suggested default, adopted here). Florida is the genuine overlap and is sequenced as soon as out-of-state expansion begins — but note Florida is the **most fragmented and most expensive** (T3-heavy) tier, so it is *not* first despite shared value; GA T1 completion and 1–2 cheaper out-of-state proofs (Charlotte/Nashville) come first.

**Capacity reality check:** items 1–3 (≈2–5 eng-weeks total) are plausible inside the next quarter *after* the §2.0 loop gate. Items 4–10 (≈15–35 eng-weeks) are **not** a 6-month plan for a small team — see §8 resource gap. Do not commit to a 10-jurisdiction timeline; commit to GA-metro completion and re-evaluate against measured demand.

---

## 6. Open questions and unknowns

Genuinely undecided; do not pretend otherwise.

1. **Which signals matter for Market B?** Unknown until an actuarial validation study runs against retrospective claim data. Until then: collect broadly, structure for post-hoc analysis (already the design). **Do not optimize collection toward unvalidated signals.**
2. **Attestation derivability per jurisdiction.** Open for every jurisdiction beyond Accela. Must be measured as scrapers are added (§3.1).
3. **Cache hit-rate reality.** No data. The entire unit-economics thesis rests on a hit rate nobody has measured. Resolve via instrumentation (§2.4) the moment the loop runs.
4. **Vendor/portal type per target metro.** Unknown without the fragmentation audit. All §5 out-of-GA tiers are provisional.
5. **Demand itself.** Whether Market A users pay at volume is unvalidated (see the broader GTM discussion). Cheapest resolution: a willingness-to-pay test on the legacy path *now*, in parallel.

---

## 7. Phantom-decision reconciliation (must-fix hygiene)

This is a documentation-integrity blocker, surfaced per the task's escalation clause.

**The problem:** Three artifacts reference strategic decisions that **do not exist** in `DECISIONS.md`:

- The **task prompt** cites D29 (carrier thesis), D30 (agent channel), D37 (hard-market strategy).
- **`docs/PR9_SCOPE.md`** (line 11) cites D29 and D30 as "the strategic context."
- **`src/lib/agent/schemas.ts`** asserts the attestation fields are *"locked by D29/D30 strategic decisions."*

`DECISIONS.md` contains D1–D27 and D32–D35. **D28–D31, D36, and D37 are absent.** The only decision that addresses the carrier thesis is **D34 — OPEN, unratified, gated on Cameron + counsel** (data-licensing/redistribution legal blockers).

**Why it matters:** code and scope docs are treating an ungated, legally-unscoped pivot as settled law. That's how a pivot accretes without a decision — the exact failure mode `DECISIONS.md` exists to prevent (cf. D33's "document the deviation, don't let it become precedent").

**Recommended fix (a short `docs:` PR, separate from this one):** either
(a) **author D29/D30/D37** in `DECISIONS.md` if those decisions were actually made (and reconcile them with D34's open legal questions), **or**
(b) **rebase the references** in `PR9_SCOPE.md` and `schemas.ts` onto **D34**, and mark the attestation fields as "retained as cheap optionality per D34 (OPEN)" rather than "locked by D29/D30."

Until reconciled, **the attestation schema should be preserved** (it's free and Market-A-useful) but **not described as backing a ratified carrier product.**

---

## 8. Blockers and resource gaps

| Severity | Item | Detail | Cost to resolve |
|---|---|---|---|
| 🔴 Blocker | **No analytical engine** | The agent loop and all tools are stubs; nothing produces a report. Data-collection optimization is premature until §2.0 lands. | ~7–12 eng-weeks to first report |
| 🔴 Blocker | **No cache instrumentation** | The unit-economics thesis (hit-rate subsidizes misses) is untested. Cannot tune TTL or pre-warming. | ~0.5 eng-week (after `search_permits` is real) |
| 🟡 Structural | **Scraper field gap** | Scraper extracts fewer fields than schema/analysis need; contractor data absent, not dirty. Affects both markets. | ~3–4 eng-weeks (contractor + finaled/expiration extraction) |
| 🟡 Structural | **`jurisdictionSchema` overstates coverage** | dekalb/fulton/cobb are enum'd with no scraper. Invites references to non-existent coverage. | Trivial (don't enum until built) |
| 🟡 Process | **Phantom decisions (§7)** | D29/D30/D37 referenced in prompt, PR9_SCOPE, and code; absent from DECISIONS.md. | ~0.5 eng-week `docs:` PR |
| 🟠 Missing inputs | **Two referenced docs don't exist** | `JURISDICTION_FRAGMENTATION_AUDIT.md` and `docs/COMPETITIVE/BUILDFAX_SAMPLE.md` are absent → §5 out-of-GA tiers and contractor-hygiene benchmarking are unverified. | Fragmentation audit ~1–2 eng-weeks; BuildFax sample analysis ~0.5 wk |
| 🔴 Resource | **Engineering capacity vs. ambition** | The repo pattern suggests a very small team (founder + AI coding agents). A 10-jurisdiction, 0–12-month expansion (~15–35 eng-weeks out-of-GA, *on top of* ~7–12 to first report) **is not credible at that capacity.** Either narrow scope to GA-metro completion + 1–2 proof metros, or name the hiring/capital needed. **This is a real gap, not hand-waved.** |

### Bottom line

Sequence is: **(1) make the loop produce one report against Atlanta → (2) instrument the cache → (3) close the scraper field gap (contractor + attestation inputs) → (4) complete GA-metro (DeKalb/Fulton/Cobb, mostly T1) → (5) measure demand and hit-rate before any out-of-state expansion.** Market B stays cheap optionality (preserve attestation schema, append-only permits) and ships *nothing* market-specific until D34 is ratified and counsel clears data licensing. Fix the phantom-decision references (§7) in a quick separate `docs:` PR so code stops citing decisions that don't exist.
