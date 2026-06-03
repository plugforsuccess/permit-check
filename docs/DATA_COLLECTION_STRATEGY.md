# Data Collection Strategy — PermitCheck

**Status:** Draft for review (rev. 2). **Owner:** Cameron Wiley. **Author:** agent (claude/georgia-permit-ingestion).
**Date:** 2026-06-03.

This is an analysis-and-recommendation document. **No code ships from it.** It feeds the post-MVP roadmap and the (gated) Market B preparation work.

> **Revision note.** Rev. 1 wrongly claimed "there is no analytical engine yet." That was an error: PermitCheck **ships a paid AI report in production today** via the legacy engine (see §1). Rev. 2 corrects the spine to: *legacy engine is live; the new Inngest agent loop is a structured-output upgrade that's stubbed; the data layer should be **ingestion-first** where Georgia jurisdictions allow it.*

> **Framing.** **Market A (real-estate transaction participants) is the live priority. Market B (insurance-carrier data licensing) is gated optionality** — the only decision on record is **D34 (OPEN, gated on Cameron + counsel** for data-licensing/redistribution). The task prompt, `PR9_SCOPE.md`, and `schemas.ts` cite **D29/D30/D37, which do not exist in `DECISIONS.md`** (see §7).

---

## 1. Current-state audit

The task assumed working multi-jurisdiction scrapers, an instrumented cache, and an agent loop producing reports. Actual state, verified against code:

| Audit question | Reality (2026-06-03) |
|---|---|
| **Jurisdictions scraping** | **Atlanta + Gwinnett**, one Accela ACA portal scraper (`lib/accela/scraper.ts`). The schema enum lists `dekalb/fulton/cobb` "per D3" but **no scrapers exist behind them.** |
| **Fields extracted → where** | `PermitRecord` = recordNumber, type, status (Issued/Finaled/Expired/Void/In Review/Unknown), filedDate, issuedDate, description, address, module, inspections. **No contractor, valuation, parcel_id, or finaled_date.** Feeds the **legacy** `lookups`/`permits` path. |
| **Property cache + instrumentation** | `properties`/`permits_v2` tables exist (migration 019, on prod). The cache read/write path (`search_permits` tool) **throws `not_implemented`** — never exercised, **zero hit/miss instrumentation.** The live engine uses the legacy tables + a 24h cache (`lookup/initiate`), not the 30-day per-property cache. |
| **Agent loop end-to-end** | **Two engines.** **(a) Legacy — LIVE:** `lookup/initiate` (scrape) → Stripe webhook → REAPI enrich → **`generatePermitSummary()` (real Sonnet call)** → store in `reports` → **`sendReportEmail()`**. Ships paid reports today. **(b) New Inngest agent loop — STUBBED:** all 8 steps + 4 tools throw `not_implemented`; `USE_INNGEST_REPORTS=false`. |
| **Data sources beyond permits** | **Property records: REAPI** (live, legacy — year built, sqft, assessed value, owner-occupied, investor-owned). **Contractor licenses: none** (not extracted). **Code violations / footprint: stub tools.** `system_attestation_profile`: schema contract only, never populated (lives in the stubbed path). |

### What this means

There **is** a working report engine — the **legacy summary path**, in production, delivering paid AI reports. So data-collection optimization is **not premature**; improvements (more jurisdictions, contractor extraction, better caching) benefit the live product immediately.

What's *not* built is the **structured, attestation-bearing output** (`system_attestation_profile`, per-permit `attestation_status`, evidence-cited red flags) — that lives only in the stubbed Inngest path. The live engine produces a good consumer summary, not that structured signal. The two-market strategy is premised on that structured output, so "the engine that produces *the structured signal*" is the real gap — a much narrower claim than rev. 1's.

**Cutover context:** per `CLAUDE.md`'s parallel-tables strategy, the new path is meant to *replace* the legacy one once `USE_INNGEST_REPORTS` flips. Until then, the legacy engine is the product and the optimization target; the new path is the upgrade.

---

## 2. Market A data-collection plan (0–12 months)

### 2.1 Acquisition model: ingestion-first, per Georgia reality

The decision is **per-jurisdiction**, driven by how the county exposes data. Operator-verified inventory (2026-06-03; endpoints/fields to confirm at build time — egress-blocked from this environment):

| Model | Jurisdictions | How | Effort |
|---|---|---|---|
| **Bulk GIS / open-data ingest** (turn-key) | **City of Atlanta**, **Fulton County** | Pull the published "Building Permits" FeatureServer/CSV into the local DB; serve lookups from local DB | **Easy** — one GIS-ingest pipeline, ~1–3 wk to first county, ~0.5–1 wk each after |
| **Scheduled CSV / open-records drop** | **Gwinnett, DeKalb** | Don't fight the portal — arrange a recurring CSV export from the planning dept; ingest the CSV on a schedule | **Medium** — CSV ingester (~1 wk) + the data-sharing arrangement (ops/relationship, BuildFax-style) |
| **On-demand portal scrape** | **Chatham/Savannah (eTRAC)** + most of GA | Live per-address scrape at request time + cache | **Hard/fragile** — current Accela approach; only where demand justifies |

**Key wins from this map:**
1. **Migrate Atlanta off the fragile scraper to clean ingestion.** Highest-volume jurisdiction, currently portal-scraped, has a bulk feed → replace the scraper with an ingest job. Reliability + cost + latency win on the jurisdiction you already serve.
2. **Add Fulton (major metro county) cheaply** via the same pipeline. Atlanta + Fulton ≈ a large share of metro-Atlanta transaction volume, via the easy path.

**The honest ceiling:** ingestion-first yields **two** turn-key GA jurisdictions. Breadth beyond Atlanta + Fulton requires the CSV-drop model (Gwinnett/DeKalb) or portal scraping (everyone else). "Ingest everything" is not available in Georgia; "ingest the two that allow it, arrange CSV drops for the next two, scrape only where forced" is.

**ARC (Atlanta Regional Commission)** is a macro aggregator (counts by tract/city) — useful for a **"State of Unpermitted Work" marketing/data report** and market context, **not** a per-property lookup source. Don't wire it into the report engine.

**Out-of-state (Charlotte, Nashville, Tampa, Orlando…):** unknown until each is inventoried the same way. The GA pattern (mostly portals/FOIA, a few GIS) likely repeats. `JURISDICTION_FRAGMENTATION_AUDIT.md` does not exist yet (see §8) — building it = running the same FeatureServer/CSV/portal test per target metro.

### 2.2 What to build: the bulk-ingest pipeline

A per-jurisdiction sync job: (1) pull the GIS/CSV feed (paginated API or file), (2) normalize fields to the `permits_v2` schema, (3) **upsert** on `(jurisdiction, permit_number)` (the unique constraint exists), (4) re-sync on a schedule tuned to the county's update cadence. This is clean API-pulls + DB upserts — **not** HTML scraping. ~2–4 eng-weeks for the pipeline + Atlanta + Fulton.

Lookups then check the **local DB first**, fall back to live scrape only for portal-only jurisdictions not yet ingested.

### 2.3 The field-depth caveat (verify before relying on bulk feeds)

Bulk feeds give **coverage + status**, not necessarily **depth**:
- **Fulton** (per inventory): Permit ID, Job Type, Address, SqFt, **Parcel PIN**, Status — **but no contractor, no finaled/inspection date, no valuation.**
- **Atlanta:** permit stages (ACA Pending/Under Review/Issued/Closed), zoning, lat/long.

Implications:
- **`attestation_status` from status alone is partial.** Full PR9 logic wants `finaled_date`; a bulk feed with only a status string gives `finaled`/`issued_open`/`void` but blurs `expired_unfinaled`. Document per-feed.
- **Contractor data still absent.** §2.4's contractor work can't be satisfied by these bulk feeds — contractor name/license likely require the **portal detail page**. So even for Atlanta/Fulton, the richest reports may use a **hybrid**: bulk-ingest the permit list, then enrich *only high-signal permits* from the portal. Don't over-build this; flag it as optional depth.

### 2.4 Contractor data hygiene — extract before clean

Contractor data isn't dirty, it's **absent** (scraper drops it; bulk feeds mostly lack it). Sequence: (1) **extract** contractor name/license (portal detail page or any feed that carries it) ~1–2 wk; (2) **normalize** owner-builder variants to one `owner_builder` flag ~0.5 wk; (3) **license status/disciplinary** = new external source (GA licensing board), ~2–4 wk, defer until requested. Avoid BuildFax's "popularity rating" failure mode — surface structured facts, not decorative stats.

### 2.5 Cache strategy — instrument first

No instrumentation exists. (1) Emit `cache_hit`/`cache_miss` events with `jurisdiction` + `age_at_hit` when the cache path is implemented (~0.5 wk) — precondition for everything else. (2) Default 30-day TTL. (3) For ingested jurisdictions, "freshness" = your **re-sync cadence**, not a per-lookup TTL — set it to the county's update interval. (4) Pre-warming: defer until instrumentation proves repeat-query concentration.

### 2.6 Latency + cost

Live engine isn't instrumented for the agent budget. Scrape is the latency risk (Accela throttles); **ingested jurisdictions remove that risk entirely** (local-DB hit = milliseconds), which is a strong argument for the ingestion-first path. Targets (SPEC/CLAUDE): LLM ≤ **$2/report**; REAPI ~$0.10–0.50; cache/ingest hit-rate is the margin lever.

---

## 3. Market B preparation — gated optionality only (D34)

Restricted to moves that cost ~zero, help Market A anyway, and avoid foreclosing Market B. No Market-B-specific spend until D34 ratifies and counsel clears licensing.

- **Per-permit attestation:** schema already locked (`schemas.ts`, `PR9_SCOPE.md`) and consumed by Market A analysis — implementing PR9 *is* the attestation work. **Coverage caveat:** derivable only where the source exposes status (+ ideally `finaled_date`). Bulk GIS feeds expose status (good); portal scrapes can fetch detail (good); CSV drops vary. Record attestation-derivability per jurisdiction as a column in the future fragmentation audit. **Finding, not a workstream.**
- **Ingestion-first *is* Market-B-aligned.** A jurisdiction you've bulk-ingested into the local DB is already most of the way to the bulk/retrospective capability Market B needs — the corpus exists. This is the genuine overlap: building ingestion for Market A's Atlanta/Fulton *also* builds the substrate a carrier book-analysis would run against. No extra spend; just don't throw the ingested data away.
- **Historical depth:** record max achievable lookback per feed (cheap metadata). No backfill spend pre-ratification.
- **Bulk processing / point-in-time:** the one cheap rule worth adopting now — **`permits_v2` is append/upsert, never hard-deleted** (`scraped_at` exists). Preserves point-in-time optionality for one operational discipline. Bulk dispatcher + Parquet export = D34-gated (~4–8 wk when greenlit).

---

## 4. Shared infrastructure (both markets)

| Item | State | Recommendation |
|---|---|---|
| Structured output (`system_attestation_profile`) | Schema exists; unpopulated | Implement via PR9; keep audience-agnostic (PR9 §"Multi-audience reuse"). |
| Property cache + ingestion | Tables on prod; logic stubbed | Implement cache path; build the bulk-ingest pipeline (§2.2). Serves both markets. |
| Contractor normalization | Not extracted | Extract → normalize (§2.4). Shared value. |
| Cost/latency observability | None | Emit `duration_ms`, LLM cost, cache/ingest hit-rate per `report_events`. ~1 wk. |

---

## 5. Geographic sequencing recommendation

Ordered, grounded in the verified GA acquisition map; Market A wins near-term conflicts (the prompt's default).

| # | Jurisdiction | Model | Effort | Rationale |
|---|---|---|---|---|
| 1 | **City of Atlanta** | Bulk GIS ingest (migrate off scraper) | ~2–3 wk (incl. pipeline) | Highest volume; replaces fragile scraper; turn-key feed |
| 2 | **Fulton County** | Bulk GIS ingest | ~0.5–1 wk on the pipeline | Major metro county; turn-key; Parcel PIN included |
| 3 | **Gwinnett County** | Scheduled CSV drop (off the portal) | ~1 wk + export arrangement | Already a market; move off live scraping to a CSV feed |
| 4 | **DeKalb County** | Scheduled CSV drop | ~1 wk + arrangement | Completes core metro; portal-locked permits |
| 5 | **Cobb County** | TBD (inventory first) | TBD | Metro completion; verify GIS vs portal |
| 6–10 | **Charlotte, Nashville, Tampa, Orlando, Jacksonville** | Inventory each first | High (T3-ish) | Out-of-state Market A; Tampa/Orlando/Jax shared with Market B (FL specialty) but most fragmented/expensive |

**A/B conflict, defaulted:** California (Market B only) → **queued post-MVP, post-D34.** Florida is shared but T3-heavy → after GA completion + 1–2 cheaper proofs. **Capacity reality:** items 1–4 (~5–7 wk) are a plausible quarter. Items 6–10 (~15–35 wk) are **not** a 6-month plan at current capacity (§8).

---

## 6. Open questions and unknowns

1. **Which signals matter for Market B?** Unknown until an actuarial validation study. Collect broadly; don't optimize toward unvalidated signals.
2. **Endpoint/field verification.** The Atlanta/Fulton feeds, their exact fields, and per-address queryability are operator-asserted, unverified from this environment. Confirm at build (run the GIS probe where egress is open, or a manual check).
3. **Do Gwinnett/DeKalb planning depts grant recurring CSV exports?** The CSV-drop model depends on it. Untested.
4. **Cache/ingest hit-rate reality.** Unmeasured; the unit-economics thesis rests on it.
5. **Demand.** Unvalidated. Cheapest test: willingness-to-pay on the live legacy path now.

---

## 7. Phantom-decision reconciliation (must-fix hygiene)

The task prompt, **`PR9_SCOPE.md` (line 11)**, and **`schemas.ts`** all cite **D29 (carrier thesis), D30 (agent channel), D37 (hard-market)** — **none exist in `DECISIONS.md`** (which has D1–D27, D32–D35). The only carrier-thesis decision is **D34 (OPEN, gated)**. Code and scope docs are treating an ungated pivot as settled.

**Fix (separate `docs:` PR):** either author D29/D30/D37 (reconciled with D34's open legal questions), **or** rebase the references onto D34 and re-label the attestation fields "retained as cheap optionality per D34 (OPEN)." Until then, preserve the attestation schema (free, Market-A-useful) but don't describe it as backing a ratified carrier product.

---

## 8. Blockers and resource gaps

| Severity | Item | Detail | Cost |
|---|---|---|---|
| 🟢 Resolved | ~~No engine~~ | **Correction:** legacy engine is live and ships paid reports. | — |
| 🟡 Gap | **Structured engine stubbed** | The attestation-bearing output (Market B premise + richer Market A) lives only in the stubbed Inngest path. | PR6→PR10, ~7–12 eng-wk |
| 🟡 Structural | **Scraper/feed field gap** | Contractor data absent; bulk feeds lack contractor + finaled-date; attestation partial without detail enrichment. | ~3–4 eng-wk |
| 🟡 Structural | **`jurisdictionSchema` overstates coverage** | dekalb/fulton/cobb enum'd with no source behind them. | Trivial — don't enum until built |
| 🔴 Blocker | **No cache/ingest instrumentation** | Unit-economics thesis untested; can't tune TTL/refresh. | ~0.5 wk |
| 🟡 Process | **Phantom decisions (§7)** | D29/D30/D37 cited everywhere, absent from DECISIONS.md. | ~0.5 wk docs PR |
| 🟠 Missing inputs | **Two referenced docs absent** | `JURISDICTION_FRAGMENTATION_AUDIT.md`, `COMPETITIVE/BUILDFAX_SAMPLE.md`. | ~1.5–2.5 wk |
| 🔴 Resource | **Capacity vs. ambition** | Small team (founder + AI agents). A 10-jurisdiction 0–12-mo expansion (~15–35 wk out-of-GA) is not credible. Narrow to GA (Atlanta/Fulton ingest + Gwinnett/DeKalb CSV) and measure, or name hiring/capital. **Real gap.** |

### Bottom line

Sequence: **(1) build the bulk-ingest pipeline; migrate Atlanta + add Fulton (turn-key GIS) → (2) instrument cache/ingest hit-rate → (3) arrange Gwinnett/DeKalb CSV drops → (4) close the contractor/attestation field gap (portal detail enrichment) → (5) measure demand before any out-of-state expansion.** The live legacy engine serves Market A throughout; the new Inngest path adds the structured/attestation output (Market B optionality + richer Market A). Bulk ingestion doubles as the Market-B corpus substrate at no extra cost — but ships nothing Market-B-specific until D34 ratifies and counsel clears licensing. Fix the phantom-decision references (§7) in a quick separate PR. **Confirm the Atlanta/Fulton endpoints before building** — they're operator-verified but unconfirmed from here.
