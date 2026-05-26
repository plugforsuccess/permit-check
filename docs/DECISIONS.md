# Decisions log — PermitCheck

This file records contradictions between `CLAUDE.md`, `docs/SPEC.md`, and the
existing codebase, plus the resolutions Cameron signed off on. New
contradictions go at the top with a date and resolution. Old entries stay —
we don't delete history.

Format: each entry is a short heading, the conflict, and the resolution. If a
resolution changes later, add a new dated entry pointing back to the old one
rather than editing it in place.

-----

## 2026-05-26 — D35: Scope expands beyond Accela to include ArcGIS open-data feeds

### D35. ArcGIS Feature Service integration approved for jurisdictions that publish permit data via open data instead of Accela ACA

- **Conflict:** D34 (2026-05-26) scoped jurisdiction support to
  Accela-only. Manual verification on the same day confirmed Fulton
  County does not run on Accela — `aca-prod.accela.com/fulton/` does
  not load. Fulton instead publishes permit data through an ArcGIS
  Hub instance at `gisdata.fultoncountyga.gov` (sample dataset
  confirmed 2026-05-26 with real address-level rows including
  `Number`, `Type Description`, `Initiated Date`, `Location`, and
  workflow task fields; data source attribution shows `ARCGIS` as the
  `created_user`). D34's Accela-only constraint blocks Fulton.
- **Resolution:** Scope expands to **also include ArcGIS Feature
  Service open-data feeds** as a second supported integration type,
  alongside Accela ACA. Each Georgia jurisdiction is classified at the
  address gate as one of:
  - **Accela ACA** (existing path: `lib/accela/`)
  - **ArcGIS Feature Service** (new path, location TBD pending framework
    vs one-off decision below)
  - **Out of scope** (every other system — Tyler EnerGov, Infor CIVICS,
    SagesGov, CloudPermit, Clariti, Community Connect, custom — gated
    to waitlist signup)
- **Why ArcGIS belongs in scope and the others don't:** ArcGIS Feature
  Services are a REST API returning structured JSON. No browser
  automation, no scraping fragility, lower latency, lower cost. The
  failure modes look more like "schema column renamed" than "DOM
  selector broke." That's strictly closer to how the deterministic
  layer of the agent is supposed to behave (CLAUDE.md "deterministic
  layer" rules). Tyler EnerGov, Infor CIVICS, SagesGov, etc. each
  require browser-based scraping against a different proprietary UI;
  adding any of them is a per-system framework. ArcGIS Hub is a single
  framework that covers any jurisdiction publishing through it.
- **Sequenced rollout:**
  1. **D35 entry (this commit).** Decision logged. No integration code
     yet.
  2. **Framework vs one-off pick (next):** Cameron confirms whether
     the ArcGIS integration is built as a Fulton-specific module or as
     a generic `lib/scrapers/arcgis/` framework that handles any ArcGIS
     Hub permit feed. Framework version costs ~2x but pays back the
     first time a second GA county on ArcGIS is added (and Chatham,
     among others, is a candidate).
  3. **Feature Service URL captured:** Cameron pastes the underlying
     ArcGIS REST endpoint for Fulton's permit dataset (something
     ending in `/FeatureServer/0` or `/MapServer/0`). The integration
     can't be written without it; the Hub page hides the raw URL.
  4. **Integration PR.** New code under either
     `lib/scrapers/arcgis/` (framework) or `lib/fulton/` (one-off).
     Adds `getJurisdiction("FULTON_GA")`-equivalent for the GIS path.
     Eval evidence: a real query for a known Alpharetta-area address
     (e.g. `13020 Providence Road, Alpharetta, GA, 30009`, confirmed
     2026-05-26 to exist in the dataset as `PLR240011`).
  5. **Inventory + address-gate update.** Fulton flips from "out of
     scope" to "in scope (GIS)" in `scripts/discovered-jurisdictions.json`.
     Detect/route logic gains a "what backend does this jurisdiction
     use" branch.
- **Quirks to handle in the parser:** the Fulton dataset is
  **denormalized** — one row per workflow task per permit, not one row
  per permit. Filter to `Task - Task Code = B-ISSUEPER` (or whatever
  the issued-permit task code is per jurisdiction) to collapse to one
  row per permit before returning to the agent. Document the filter as
  a per-jurisdiction config field so other ArcGIS-published feeds with
  different workflow encoding can override it.
- **Out of scope of D35:** Tyler EnerGov, Infor CIVICS, SagesGov,
  CloudPermit, Clariti, Community Connect, and custom systems. Each
  remains gated to waitlist signup. If any of these later needs
  support, a fresh D-entry authorizes it — D35 does not.
- **Affected files (this commit):** this entry. SPEC.md and
  jurisdictions inventory updates land in the integration PR, not here.

-----

## 2026-05-26 — D34 follow-up: Google PSE retired, JSON inventory is authoritative

### D34a. `scripts/discover-jurisdictions.ts` is functionally retired; `scripts/discovered-jurisdictions.json` becomes the hand-curated source of truth

- **Conflict:** D34 sequenced the rollout around a Google Programmable
  Search Engine (PSE) script (`scripts/discover-jurisdictions.ts`) that
  searched the open web for Accela portals. Per Google's 2026-01-20
  policy change, all new PSEs are restricted to "Site Search Only" and
  cannot search the entire web. The discovery script's `searchForPortal`
  function (script lines 50–67) now returns no useful results for a
  general permit-portal search, breaking the rollout's first step.
- **Resolution:** Skip the Google step. Cameron's hand-curated
  inventory (provided 2026-05-26) is committed verbatim to
  `scripts/discovered-jurisdictions.json` and that file becomes the
  authoritative source of truth for which Georgia jurisdictions run on
  Accela. `scripts/verify-selectors.ts` already reads from that JSON
  (script line 7), so the downstream pipeline is unchanged. The
  discovery script stays in the repo for posterity / future restoration
  if Google ever reverses course, but it's not run as part of the
  workflow.
- **Confirmed Accela GA agencies (2026-05-26 inventory):**
  `ATLANTA_GA` (live), `GWINNETT` (live), `FULTON`, `HALLCO`, `COWETA`,
  and `COBB_GA` (self-hosted at `cobbca.cobbcounty.gov`, not aca-prod).
- **Confirmed non-Accela GA jurisdictions (out of scope per D34):**
  DeKalb (Infor CIVICS), Chatham (Tyler EnerGov), Clayton (Tyler
  EnerGov), Forsyth (Tyler EnerGov), Henry (SagesGov), Cherokee
  (CherokeeStatus custom), Macon-Bibb (Community Connect + Clariti),
  Mableton (CloudPermit). All gated at the address gate with waitlist
  signup.
- **SPEC.md amendment:** §2 jurisdictions line updated to name the four
  new Accela counties as the first verifiable batch and to call out
  DeKalb as out of scope (was previously listed in the first batch
  based on a pre-D34 plan that didn't know DeKalb is on Infor).
- **Rollout sequencing is unchanged from D34:** the next step is still
  `npx tsx scripts/verify-selectors.ts` against the four
  high/medium-confidence entries (FULTON, HALLCO, COWETA, COBB_GA),
  followed by selector-verified `JurisdictionConfig` additions to
  `src/lib/accela/jurisdictions.ts` per the existing per-batch PR flow.
  COBB_GA needs extra care because its portal is self-hosted — the
  selector layout is expected to match standard Accela but
  verify-selectors must confirm rather than assume.
- **Affected files (this commit):** `scripts/discovered-jurisdictions.json`
  (created); `docs/SPEC.md` §2 jurisdictions line; this entry.

-----

## 2026-05-26 — Statewide Georgia expansion (Accela-only)

### D34. Scope expands from Atlanta-metro to all 159 Georgia counties, Accela-only

- **Conflict:** `SPEC.md` scopes the MVP to Atlanta-metro residential
  property only (lines 3, 25, 33, 101, 117, 149, 242), with the
  jurisdiction enum locked to `["atlanta", "gwinnett", "dekalb",
  "fulton", "cobb"]` (SPEC §10) and address gating that rejects
  out-of-metro addresses before payment. Cameron approved expanding to
  every county in Georgia in a 2026-05-26 review. The product spec, the
  Google Places autocomplete bounds, the pre-payment address gate, and
  the agent tool enum all contradict that new scope.
- **Resolution:** The MVP's geographic scope expands to **the state of
  Georgia, Accela-only**. Counties that operate on Accela portals
  (`aca-prod.accela.com/<AGENCY>` and the validated `citizenaccess.*` /
  `accela.*` / `permits.*` variants in
  `scripts/discover-jurisdictions.ts`) are eligible to launch. Counties
  on other systems (OpenGov, Tyler EnerGov, MyGov, MUNIS, custom, or no
  online portal) are **rejected with waitlist signup** — same UX as the
  current "outside metro" gate, just with a different rule. No
  multi-portal scraper framework in this scope; that's a separate
  proposal if and when Cameron decides to commit to it.
- **Why this gets a `DECISIONS.md` entry:** The Atlanta-metro
  constraint is load-bearing in SPEC.md and shapes everything from the
  autocomplete API call to the agent tool schema. A scope change of
  this size lands in the docs or it becomes the kind of silent
  precedent CLAUDE.md warns against. Logged here, then SPEC.md is
  amended to match; the existing audit trail (D26, D33) is the
  template.
- **Sequenced rollout — no big-bang PR:** Adding ~159 jurisdiction
  configs in one PR violates the eval-evidence rule (every
  `/lib/accela/**` change owes evidence per CLAUDE.md) and risks
  shipping unverified `columnMap` indices that silently mis-parse
  permit data. The rollout proceeds:
  1. **PR (this one):** SPEC scope language updated; D34 logged;
     `scripts/discover-jurisdictions.ts` `TARGETS` expanded to all 159
     Georgia counties. No `jurisdictions.ts` changes yet — that file
     stays at Atlanta + Gwinnett.
  2. **Discovery run (Cameron, locally):** `npx tsx
     scripts/discover-jurisdictions.ts` with Google CSE env vars set.
     Output `scripts/discovered-jurisdictions.json` is committed as the
     source of truth for which GA counties are Accela-served.
  3. **Selector verification PRs (one per batch of ~10 counties):**
     `npx tsx scripts/verify-selectors.ts` against each high-confidence
     portal; verified `JurisdictionConfig` entries (`columnMap`,
     `hasQuadrant`, `hasDateRange`, pagination/results selectors) added
     to `jurisdictions.ts`; eval evidence attached per PR per the
     existing rule. The `detectJurisdiction()` function and
     `isZipSupported()` gate update in lockstep with each batch.
  4. **Address-gate flip:** Google Places autocomplete bounds widen
     from Atlanta-metro to the state of Georgia bounding box; the
     pre-payment "outside metro" rejection becomes "county not on
     Accela — waitlist." Lands in the same PR that updates
     `isZipSupported()` to the statewide list. The tool-input
     `jurisdiction` field in SPEC §10 changes from a closed enum to an
     open string with runtime validation against `JURISDICTIONS`.
- **Out of scope of D34:** non-Accela portals. If a county is on
  OpenGov / Tyler EnerGov / MyGov / MUNIS / custom and Cameron later
  decides to support it, that requires a `lib/scrapers/` framework PR
  and a fresh decision entry — D34 does not authorize it.
- **Eval gate is unchanged:** Greenwich St SW remains golden set #1.
  Each new jurisdiction PR adds at least one golden-set fixture for
  that county before the jurisdiction is enabled in production. No
  jurisdiction ships dark.
- **Affected files (this PR):** `docs/SPEC.md` (scope language: lines
  3, 25, 33, 101, 117, 149, 242, plus the §10 tool-schema enum gets a
  forward-looking note); `scripts/discover-jurisdictions.ts` (`TARGETS`
  list).

-----

## 2026-04-30 — PR5 prep: flag-flip ceremony, anonymous payments, intent default

### D33. `USE_INNGEST_REPORTS` flag-flip ceremony moves from PR5 to PR6
- **Conflict:** The original cutover rule (specified before the agent
  loop scaffolding strategy was finalized) said `USE_INNGEST_REPORTS`
  flips to `true` in staging the same day PR5 merges, and in prod
  within 48h. PR3 ships the orchestrator with eight `step.run` calls
  that all throw `not_implemented` until real implementations land.
  Flipping the flag in PR5 with stub steps produces only failed report
  runs — no useful signal, only Inngest dashboard noise.
- **Resolution:** **The flip ceremony moves from PR5 to PR6.** PR5
  ships the plumbing with `USE_INNGEST_REPORTS=false` as the default.
  The flag flips to `true` in staging the same day PR6 (deterministic
  steps 1+2: normalize + parcel) lands, and to prod within 48h of
  staging verification. The 48-hour staging-to-prod window is unchanged;
  only the trigger PR moves.
- **Why this gets a `DECISIONS.md` entry instead of just doing it:** A
  deviation from a documented rule, even a correct deviation, lands in
  the docs or it becomes precedent for "we don't have to follow the
  documented rule when it's inconvenient." Document the change, follow
  the changed rule, hold the line. Same logic as the staging
  conversation (D26 pre-customer extension) and the schema-deviation
  process note (D32 process tail).
- **Affected files:** `docs/PR_ROADMAP.md` PR5 entry (rule rewritten);
  PR6 entry (flip ceremony added as acceptance).

### D33 (amended 2026-04-30 with PR6) — flip on prod Vercel directly until staging exists

- **Original rule (above):** "same-day staging flip of
  `USE_INNGEST_REPORTS=true` after PR6 merge; prod flip within 48h of
  staging verification."
- **Amendment:** PermitCheck has no staging Vercel environment and no
  staging Supabase (per D26). The 48-hour staging-then-prod window
  collapses to **"flip on prod Vercel directly"** until the staging
  environments are provisioned. PR6 verification ceremony happens by
  paying $29 in Stripe test mode against prod Vercel, observing the
  `reports_v2` row + Inngest event + `step_started`/`step_completed`
  events for normalize + parcel + the expected step 3 throw. The 48-hour
  observation window still happens — just on prod, not on staging.
- **Trigger to retire amendment:** same as D26 — first non-Cameron $29
  settlement triggers staging provisioning across **both** Supabase
  (D26) and Vercel (this amendment). After staging exists across both
  surfaces, the original 48-hour staging-then-prod window applies to
  all future flag flips. No "one more direct-to-prod" — first paying
  customer is the hard cutoff for both staging gates.
- **Operational ceremony for PR6 specifically:**
  1. PR6 merges → prod Vercel redeploys → set `USE_INNGEST_REPORTS=true`
     in Vercel Production env vars.
  2. Run a $29 Stripe test-mode payment against the live site
     (Cameron's test card).
  3. Verify in prod Supabase: `reports_v2` row exists, normalized data
     flows through, parcel resolved, `report_events` shows 4 rows
     (started/completed for normalize and parcel).
  4. Verify the agent loop fails at step 3 (plan) with `not_implemented`
     — that's expected through PR9.
  5. Verify the auto-refund handler fired: `reports_v2.status='failed'`,
     `report_events` includes `event_type='refunded'`, Stripe shows the
     test-mode payment refunded with `idempotency_key` matching
     `reports_v2.id`.
  6. Observe for 48 hours before authorizing PR7 (eval harness, which
     runs against the deterministic-only path PR6 just shipped).


### D34. Anonymous payments stay on legacy path during the dual-path window
- **Conflict:** `reports_v2.user_id` is `NOT NULL` (PR4 / migration 019).
  Legacy `lookups.user_id` is nullable — anonymous lookups exist today.
  When `USE_INNGEST_REPORTS=true` flips (PR6), an anonymous payer's
  `reports_v2` insert fails on the NOT NULL constraint.
- **Resolution:** During the dual-path window, payments where
  `lookups.user_id IS NULL` route to the **legacy inline path** instead
  of the new Inngest path. The new path's branch logic in
  `src/app/api/webhooks/stripe/route.ts` checks `lookup.user_id` first
  and falls through to legacy when null. The branch is named explicitly
  (not a buried `if (!user_id)`) and tagged with a `TODO(D34)` comment
  pointing here.
- **Trigger to retire:** PR8 (magic-link auth) makes authentication a
  precondition for payment. After PR8 ships, unauthenticated checkout
  paths are removed and the D34 branch is unreachable. **The branch
  deletion happens in PR8 itself, not as a follow-up** — same PR that
  removes the unauth path also removes the dead-code branch.
- **Do not** migrate this branch's logic into a permanent design
  pattern. It exists to bridge a known gap during a known window.

### D35. Report intent hardcoded to `"flip"` until form collection ships
- **Conflict:** The `report.requested` Inngest event schema (PR3,
  `src/inngest/orchestrator.ts`) requires
  `intent: "flip" | "rental" | "primary_residence" | "portfolio_hold"`.
  The current lookup form does not collect investor intent. PR5 needs
  to emit the event from the Stripe webhook with a populated `intent`.
- **Resolution:** **PR5 hardcodes `intent: "flip"`** in the
  `report.requested` event payload via a named constant
  (`DEFAULT_REPORT_INTENT` in `src/lib/agent/schemas.ts` or a sibling
  constants file) so the future form-rebuild PR is a one-line change,
  not a grep-and-replace. The constant carries a `TODO(D35)` comment
  pointing here.
- **Why "flip" specifically (not "rental" or another default):** Flip
  is the most common investor case in the target Atlanta-metro market.
  More importantly, the planning step's behavior on flip-intent
  (prioritize unpermitted-work detection and open-permit inheritance,
  per SPEC §10 Step 3) is the **safest default**. A flip-tuned report
  on a rental property still surfaces the right red flags even if the
  framing is slightly off. The reverse — a rental-tuned report on a
  flip property — misses the most expensive failure modes. The
  asymmetry favors flip-intent as the conservative default.
- **Trigger to retire:** when the lookup form is rebuilt to collect
  intent (separate post-MVP PR). Until then, every report runs as
  flip-intent.

-----

## 2026-04-30 — PR4 user-data write pattern (permanent)

### D32. User-data tables use service-role-only writes; no anon-key write policies
- **Conflict (surfaced during PR4 verification):** PR4's approved scope
  for `public.profiles` included an own-row UPDATE policy with `WITH
  CHECK` pinning privileged columns. Implementation shipped without
  any self-UPDATE policy, deviating from approved scope. The deviation
  was driven by the F2 lesson from PR2.8: `users.UPDATE` originally
  shipped as `USING (auth.uid() = id)` with no `WITH CHECK`, which
  permitted any logged-in user to PATCH `is_admin = true` and bypass
  payment. F2's resolution dropped the self-UPDATE policy entirely
  and routed all profile writes through Server Actions on the service
  role. Replicating that pattern on `profiles` from day one is safer
  than re-introducing a `WITH CHECK`-pinned column list that rots as
  schemas evolve.
- **Resolution:** **User-data tables use service-role-only writes; no
  anon-key write policies.** Both `public.users` (post-PR2.8 F2) and
  `public.profiles` (PR4) ship without authenticated INSERT or UPDATE
  policies. All writes route through Server Actions running with the
  service role. **This is the permanent pattern for any future user-data
  table; do not add own-row UPDATE policies even with `WITH CHECK`
  clauses.**
- **Rationale:** F2 surfaced that `WITH CHECK`-pinned column lists rot
  as schemas evolve. Every privileged column has to be remembered in
  the `WITH CHECK` clause; adding a new privileged column later without
  updating the policy is the next privilege-escalation hole. Service-
  role-only writes invert the default — clients cannot write at all,
  server code explicitly chooses what to write. Adding columns later
  doesn't introduce risk. The cost is one Server Action per write
  path; the benefit is a permanently closed escalation surface.
- **Consequence for code:** Every Server Action that writes to user-data
  tables must use the service-role client (`getSupabaseAdmin()` /
  `createServerClient()`), not the user-context client. Any code path
  that needs to write to these tables from the user's request context
  routes through a Server Action; the request never touches the table
  directly.
- **Process note:** The PR4 deviation produced the better result, but
  the process was off — the dev decided inside execution rather than
  surfacing the contradiction with approved scope first. Reinforced
  going forward: scope conflict found → stop and surface → wait for
  approval → execute. Not "deviate-and-surface-in-verification."

-----

## 2026-04-30 — PR1.6 broad-scope SKU surface deletion

### D27. PR1.6 expanded from narrow (config.pricing only) to broad (full SKU surface)
- **Conflict:** PR1.6 was originally scoped as "delete `attorney_report` /
  `agent_plan` from `config.pricing`, delete `src/app/api/subscription/*`,
  drop unused subscription columns." On execution, the dev's pre-deletion
  audit surfaced that the narrow scope would leave four orphaned columns
  (`agent_name`, `brokerage`, `stripe_subscription_id`, `subscription_status`)
  on `public.users` plus `lookups.report_type` (001) and
  `reports.matter_reference` (006), with branch logic in
  `checkout/create/route.ts:102-106` and `webhooks/stripe/route.ts:199-253`
  that handles 'standard' and 'attorney' paths but where only one ever fires.
  Half-cleaned SKU code is worse than uncleaned — the orphans become future
  "what is this for?" questions and nuisance fixes that re-litigate D19/D20.
- **Resolution:** Expanded PR1.6 to **A2 + B** (broad). Single PR rips out the
  entire dead subscription/attorney surface:
  - All four 008 columns: `stripe_subscription_id`, `subscription_status`,
    `agent_name`, `brokerage`.
  - `lookups.report_type` (001).
  - `reports.matter_reference` (006).
  - `attorneyReport` and `agentPlan` from `src/lib/config.ts`.
  - `src/app/api/subscription/*` (whole directory).
  - `src/app/api/lookup/[id]/report-type/` (whole directory — its only purpose
    was to toggle the SKU).
  - `src/app/subscribe/page.tsx` (whole route).
  - `src/lib/subscription.ts` (`hasAgentAccess`, `getSubscriptionMessage`,
    `getSubscriptionCTA` are dead).
  - `OnboardingModal` step 2 (name + brokerage fields) — collapsed to a
    single-step modal (role + volume only).
  - Dashboard subscription/profile UI block + report_type column display.
  - PDF brokerage line + entire attorney cover page block in `src/lib/pdf.ts`.
  - `report_type` branch logic in `checkout/create/route.ts` and
    `webhooks/stripe/route.ts`; subscription event handlers in
    `webhooks/stripe/route.ts`; agent branding fetch + attorney-specific
    PDF storage path branch in `report/[id]/download/route.ts`.
  - Stripe metadata fields `report_type` + `matter_reference` from
    `lib/stripe.ts::createCheckoutSession`; the function signature also
    drops the `reportType` and `matterReference` parameters.
  - `lookupInitiateSchema.report_type` enum field from `lib/schemas.ts`.
  - `LookupInitiateRequest.report_type` from `src/types/index.ts`.
  - `reportType` parameter from `sendReportEmail` and the corresponding
    "Report type" row in the email HTML.
  - README references to "litigation-grade attorney reports", "$199
    attorney-grade reports", and the `report_type` / `matter_reference`
    column descriptions.
- **Rationale:** Half-cleaned SKU code is worse than uncleaned. Cleanest
  moment for the cascade is now — zero paying customers, no live
  attorney reports, no active agent-subscribers. Every week PermitCheck
  has real users is a week the cascade gets harder.
- **Pre-flight audit (read-only via MCP, 2026-04-30):**
  - All six dropped columns were NULL on every row in prod (verified via
    `SELECT COUNT(*) WHERE <col> IS NOT NULL` per column — every count = 0).
  - `pg_depend` showed only auto-droppable dependents: `lookups_report_type_check`,
    `users_subscription_status_check`, `idx_users_subscription_status`.
    No FKs, triggers, or views.
  - The `'attorney'` enum value of `lookups.report_type` was never written
    to a row in prod — no historical signal lost by dropping the column.
- **Migration:** `018_drop_sku_columns.sql`. Idempotent (every `DROP COLUMN`
  uses `IF EXISTS`). Applied direct-to-prod via MCP `apply_migration` under
  the same expedited path established by D26 (no staging environment exists
  yet; CI label gate provides the human pause point). Ledger entry
  canonicalized from auto-generated timestamp to `'018'` matching the file
  name (same housekeeping pattern as 016/017).
- **Closes:** D19 (live pricing in code vs. MVP scope — `attorneyReport` and
  `agentPlan` deleted; D19 remains open only for the `singleLookup` $9.99
  vs. $29 pricing decision, which is independent of this PR). D20 (attorney
  report SKU undocumented — SKU now fully removed).
- **Build verification:** `npm run build` passes cleanly post-change. `npm
  run lint` shows no PR1.6-introduced errors (only pre-existing
  `no-html-link-for-pages` warnings unrelated to this work).

-----

## 2026-04-30 — PR2.8 RLS hardening expedited apply

### D26. 017 applied direct-to-prod via MCP under expedited path
- **Conflict:** PR2.8's standard apply path is "staging-first, then prod
  with `migration-approved` label." No staging Supabase project exists
  yet. F2 (the dropped self-UPDATE policy on `public.users`) is a
  **currently-exploitable privilege escalation** — any logged-in user
  could `PATCH /users?id=eq.<self>` with `{is_admin: true}` and get free
  reports forever (the `is_admin` flag bypasses payment per migration
  014). Waiting for staging delays a real fix.
- **Resolution:** `017_rls_hardening.sql` applied direct-to-prod via the
  MCP `apply_migration` tool, same expedited path as PR2.7. Justification:
  (a) F2 is exploitable now; (b) staging environment does not yet exist;
  (c) the CI `migration-approved` label gate provides the human pause
  point that staging would have. Migration is fully idempotent (every
  CREATE POLICY preceded by DROP POLICY IF EXISTS; ALTER TABLE ENABLE
  RLS is a no-op on already-enabled tables; COMMENT ON TABLE is
  unconditional). The pattern is **expedited, not standard** — once a
  staging project exists, all schema migrations route through it before
  prod, no exceptions.

- **Pre-customer phase clarification (added 2026-04-30 with PR4):**
  PermitCheck has zero paying customers as of PR4. The production database
  is functionally staging — no live customer data exists, no revenue is
  at risk from a bad migration, and the cost of provisioning a second
  Supabase project exceeds the bounded risk of a recoverable migration
  error during this phase. The expedited path (CI `migration-approved`
  label + idempotent migration + pre-flight `pg_depend` audit + post-apply
  verification) **remains the migration workflow until first paying
  customer.** This is not drift from D26's original framing — it is the
  deliberate sequencing for the pre-customer window.

  **Trigger to retire:** when the first $29 transaction settles in
  production from a non-Cameron Stripe account, the expedited path is
  permanently closed. The next migration after that event routes through
  a staging environment (provisioned at that point). No exceptions, no
  "one more expedited" — first paying customer is the hard cutoff.

  **Operational implications:**
  - Anyone reviewing this build six months from now sees the expedited
    path as a deliberate choice, not drift.
  - The retirement trigger is observable (Stripe dashboard) and unambiguous.
  - **PR5 (Stripe webhook handoff) acceptance now includes:** "first
    non-Cameron $29 transaction triggers staging provisioning before any
    subsequent migration."

- **Scope reduction:** Item 5 of the originally-planned PR2.8 (service-role
  INSERT policy on `public.profiles`) was **stripped from 017** and
  deferred to PR4. Reason: project rule that policies live in the same
  migration as the table they govern. The `public.profiles` table is
  scheduled for creation in PR4, and its INSERT policy lands there.

-----

## 2026-04-30 — Migration ledger drift (RESOLVED via PR2.7)

### D25. `supabase_migrations.schema_migrations` only records 001–003 on prod
- **Conflict:** The Supabase project `unjwbyybzfyhiavorcro` has all 15 local
  migrations' DDL effects present (every column, table, index, and policy from
  `001`–`015` exists, verified via MCP read-only queries against `pg_class`,
  `pg_policies`, and `information_schema.columns`), but
  `supabase_migrations.schema_migrations` only contained rows for
  `001/002/003`. Twelve migrations were applied through a non-CLI path (almost
  certainly the SQL Editor) and the ledger never learned about them. Two extra
  objects existed on prod with **no migration source at all** in the repo:
  `permits_lookup_record_unique` (UNIQUE on `permits(lookup_id, record_number)`)
  and `reports_lookup_id_key` (UNIQUE on `reports(lookup_id)`). A
  `supabase db push` against prod would have attempted to replay `004`–`015`;
  `009` and `010` are **not safe to replay as written** (the `CREATE POLICY`
  statements lack `IF NOT EXISTS` guards and would error mid-migration,
  leaving the schema half-applied). Full forensic detail and replay-safety
  matrix: `/docs/MIGRATION_LEDGER_AUDIT.md`.
- **Resolution:** Option A executed in PR2.7 on 2026-04-30. Cameron
  authorized direct application to prod (skipping the originally-planned
  staging-first step) because `016_ledger_backfill.sql` is fully idempotent:
  ledger inserts use `ON CONFLICT (version) DO NOTHING`; the two anomaly
  constraints are guarded by `pg_constraint` existence checks in `DO $$`
  blocks. Both anomaly UNIQUEs were verified intentional (required by
  application code paths — see `016_ledger_backfill.sql` header comment).
  Post-execution state of `supabase_migrations.schema_migrations`: rows
  `001`–`016` present, contiguous, matching the repo. Both anomaly
  constraints captured authoritatively. `supabase db diff` is now expected
  to return zero schema changes against the repo (not yet run from a clone
  with CLI access; should be the next staging-up verification).
- **Operational guardrail (still in effect — does not lapse with D25's
  resolution):**
  1. ~~No `supabase db push` against prod.~~ Theoretically safe again
     post-PR2.7, but the label gate below makes it moot — no migration
     reaches prod without the CI guardrail passing.
  2. ~~No `supabase migration up` against prod.~~ Same as above.
  3. **Every PR that touches `/supabase/migrations/**` requires the
     `migration-approved` label** before it can merge. Enforced by
     `.github/workflows/migration-guard.yml`. Only Cameron grants the
     label, after either staging verification or an explicit
     known-idempotent override (the latter is what happened for PR2.7).
  4. All DDL changes to prod continue to flow through the SQL Editor or
     the MCP `apply_migration` tool — both write the file *and* the
     ledger row atomically, the way `001/002/003` originally landed.
  5. Staging environments rebuild cleanly from `/supabase/migrations`
     against an empty DB and are the default proving ground for any
     migration before prod. (As of 2026-04-30 there is no staging
     project; setup is its own follow-up.)

  Full operational policy: `/docs/MIGRATION_GUARDRAIL.md`.

-----

## 2026-04-29 — Week 1 audit findings (open)

### D19. Live pricing in code vs. MVP scope (RESOLVED 2026-04-30)
- **Conflict:** `src/lib/config.ts:20–25` ships `singleLookup: 999` ($9.99),
  `attorneyReport: 19900` ($199), `buyerPlan: 2900` ($29/mo), `agentPlan: 9900`
  ($99/mo). D8 ruled MVP at "$29 one-time only" and deferred the $99/mo
  subscription to v1.1. Three of four live SKUs disagree with D8. Affected
  surface: `migrations/001_initial_schema.sql:27` (`report_type` column),
  `migrations/008_agent_subscription.sql`, `src/app/api/subscription/*`,
  `README.md:24`.
- **Resolution:** $29 one-time confirmed as MVP price. The $9.99 figure was
  legacy lookup-product pricing carried forward from a pre-MVP iteration —
  not a discount on the diligence report. PR1.6 already removed
  `attorneyReport` and `agentPlan` (option-a partial). This entry now closes
  the remaining `singleLookup` thread: `config.pricing.singleLookup`
  flipped from `999` to `2900` cents in a chore: PR; the four hardcoded
  `$9.99` UI strings (`page.tsx` ×2, `results/[id]/page.tsx` ×1, `README.md`
  ×1) updated to `$29` to match. `buyerPlan: 2900` stays as a placeholder
  for the v1.1 subscription that D8 deferred — it isn't wired to any code
  path today, but isn't actively misleading either; revisit when v1.1 lands.
  Stripe Checkout will display `$29.00` on the next test-mode payment;
  existing `reports.stripe_payment_intent_id` rows are unaffected (already
  settled). No production data affected.

### D20. Attorney-grade report SKU undocumented
- **Conflict:** `report_type: 'standard' | 'attorney'` runs through the schema
  (`migrations/001_initial_schema.sql:27`), checkout
  (`src/app/api/checkout/create/route.ts:102–106`), the webhook PDF path
  (`src/app/api/webhooks/stripe/route.ts:199–253`), and
  `migrations/006_matter_reference.sql`. Neither `SPEC.md` nor `CLAUDE.md`
  mentions an attorney-grade tier.
- **Resolution:** Pending Cameron. Either fold under the $29 MVP and drop, or
  write the SKU into SPEC §1 / §11. Tied to D19.

### D21. Auth uses passwords, not magic-link
- **Conflict:** SPEC §3 ("email + magic link, no password") and §5
  ("magic-link auth (email)") versus `src/app/dashboard/page.tsx:75–95`, which
  calls `supabase.auth.signUp({ email, password })` and
  `signInWithPassword`. Recent commit `eacd9ef` added a show/hide password
  toggle — the codebase is moving *toward* passwords, not away.
- **Resolution:** Pending Cameron. Switch to magic-link before launch (and
  remove the password UI), or amend SPEC §3/§5 to allow passwords for v0.

### D22. Vitest path alias is broken
- **Conflict:** `vitest.config.ts:4` defines the alias key as `"@/"` (trailing
  slash). Standard `@/lib/...` imports resolve to `./src//lib/...` and fail.
  Existing tests in `src/__tests__/` use relative paths to dodge the bug; new
  tests written per the spec's convention will fail.
- **Resolution:** Fix as part of PR6 (eval harness): change the alias key to
  `"@"` and the value to `./src`. No controversy — recorded here for the
  trail.

### D23. `lib/env.ts` is not Zod-validated and does not fail at boot
- **Conflict:** `CLAUDE.md` §4 requires "Validated with Zod at boot via
  `lib/env.ts`. Server fails to start on misconfiguration. Never read
  `process.env.X` directly." Reality: `src/lib/env.ts:10–45` is a string-array
  check called lazily from API routes, and `src/lib/config.ts:3–10` reads
  `process.env.X` directly with `|| ""` fallbacks (silent misconfig). D13
  already schedules PR2 for PII redaction but does not capture the
  Zod-at-boot requirement itself.
- **Resolution:** Lands in PR2 alongside D9 and D13. Replace lazy validation
  with a Zod schema validated at module load; route `config.ts` through the
  typed export; remove direct `process.env.X` reads outside `lib/env.ts`.

### D24. Webhook does PDF + email + summary inline (beyond the agent run)
- **Conflict:** D6 addresses moving the *report generation* off the webhook.
  The same webhook (`src/app/api/webhooks/stripe/route.ts:152–310`) also runs
  property-data fetch, AI summary, PDF generation (with a 20s race), Storage
  upload, and Resend email — all within the Stripe 30s budget. Per
  `CLAUDE.md` §11, the same anti-pattern applies to the side-effects chain,
  not just the analysis call.
- **Resolution:** Lands in PR5 alongside D6. The post-payment side effects all
  move into Inngest steps; the webhook becomes "verify, mark paid, enqueue,
  return 200." Same `USE_INNGEST_REPORTS` flag and same 48h
  staging→production cutover.

-----

## 2026-04-29 — PR1 docs reconciliation

### D1. Next.js version
- **Conflict:** Spec §2 said "Next.js 14"; old `CLAUDE.md` said "Next.js 16";
  `package.json` is `next@16.2.0`.
- **Resolution:** Stay on 16.2.0. Both docs updated to match.

### D2. Scraper engine
- **Conflict:** New `CLAUDE.md` §2 prescribed Puppeteer for scraping; the
  working code in `src/lib/accela/scraper.ts` uses `playwright-core`.
- **Resolution:** Keep Playwright for scraping. Puppeteer (`puppeteer-core` +
  `@sparticuz/chromium-min`) stays for PDF generation only. `CLAUDE.md` §2
  updated.

### D3. Supported jurisdictions
- **Conflict:** Both docs listed `atlanta | dekalb | fulton | cobb`; the code
  ships `ATLANTA_GA` and `GWINNETT_GA` (`src/lib/accela/jurisdictions.ts`).
- **Resolution:** Add Gwinnett to the supported list. The full set going
  forward is `atlanta | dekalb | fulton | cobb | gwinnett`. The
  `search_permits` tool enum in spec §4 will include `gwinnett`.

### D4. Package manager
- **Conflict:** `CLAUDE.md` §8 referenced `pnpm eval`; repo has
  `package-lock.json` (npm).
- **Resolution:** Standardize on npm. `CLAUDE.md` updated to `npm run eval`.

### D5. Per-search vs per-property cache
- **Conflict:** Existing schema (`supabase/migrations/001_initial_schema.sql`)
  uses `lookups` + `permits.lookup_id` (per-search); spec §3 and `CLAUDE.md`
  §7 require `properties` + `permits.property_id` (per-property, 30-day TTL,
  shared across users).
- **Resolution:** Parallel tables. PR4 adds `properties`, `permits_v2`,
  `report_events`, `reports_v2` in a new migration. Legacy `lookups` and
  `permits` stay live behind the `USE_INNGEST_REPORTS` flag. Legacy
  deprecation is a separate PR scheduled 30 days after the new path runs
  cleanly in production. **Do not** one-shot replace.

### D6. Reports in webhook vs Inngest
- **Conflict:** `src/app/api/webhooks/stripe/route.ts:200` runs the report
  inline with a self-imposed 20s budget — exactly the anti-pattern called
  out in `CLAUDE.md` §11. The 90s p95 target cannot be hit inside a Stripe
  webhook.
- **Resolution:** PR3 wires Inngest. PR5 swaps the webhook to enqueue a
  `report.requested` event and return 200 immediately, gated on
  `USE_INNGEST_REPORTS`. **PR5 acceptance criteria explicitly include
  flipping the flag to true in staging on the same day PR5 merges, and in
  production within 48 hours.** The dual-path does not live indefinitely.

### D7. API routes vs Server Actions for mutations
- **Conflict:** `CLAUDE.md` §4 says "Server Actions for mutations. API routes
  are reserved for webhooks." Repo has 22 API-route mutations
  (`/api/watchlist/add`, `/api/user/onboarding`, `/api/lookup/initiate`,
  `/api/checkout/create`, etc.).
- **Resolution:** Forward-only. New mutations are Server Actions; the
  existing 22 are grandfathered and will be migrated opportunistically when
  touched for other reasons. `CLAUDE.md` §4 updated.

### D8. Pricing
- **Conflict:** Spec §11 acceptance required both `$29` one-time and `$99/mo`
  subscription Stripe flows.
- **Resolution:** Ship `$29` one-time only for MVP. Subscription is a v1.1
  feature. Spec §11 updated.

### D9. Model IDs
- **Conflict:** `src/lib/summary.ts:433` uses `claude-sonnet-4-20250514`.
  Spec/`CLAUDE.md` say "Sonnet 4.5" / "Opus" without pinned IDs.
- **Resolution:** Pin via env vars in PR2:
  - `ANTHROPIC_MODEL_ORCHESTRATOR=claude-sonnet-4-5`
  - `ANTHROPIC_MODEL_REPORTER=claude-opus-4-7`

  Fallback if cost-per-report on the golden set exceeds `$2.00`: downgrade
  reporter to `claude-opus-4-6`. **Do not** downgrade the reporter to a
  Sonnet — quality is the product on the generation step.

### D10. MLS data and unauthorized practice of law
- **Conflict:** Old `CLAUDE.md` had two "Do not" rules that the new
  comprehensive draft dropped: no scraping FMLS/GAMLS (ToS violation), and
  no legal conclusions in user-facing copy.
- **Resolution:** Both reinstated in `CLAUDE.md` §11. The legal-conclusions
  rule is non-negotiable given the Greenwich St litigation — output that
  could be characterized as the unauthorized practice of law is a real
  liability for Cameron personally, not just for the product.

### D11. Admin review gate
- **Conflict:** Spec §6 requires Cameron-reviewed first 100 reports; PR plan
  did not surface this in the user-facing flow.
- **Resolution:** PR5 writes reports as `pending_review` and gates
  auto-delivery behind `AUTO_DELIVER_REPORTS` (default false until 100
  reviewed reports clear). Status page copy switches from "Your report is
  ready" to "Your report is being finalized — you'll receive it within an
  hour."

### D12. Refund policy
- **Conflict:** Spec §5 and §11 both call for auto-refund; ambiguity over
  whether "auto" meant programmatic or alert-Cameron-to-click.
- **Resolution:** Programmatic. Inngest failure handler issues the Stripe
  refund. A Slack/email notification fires to Cameron on every auto-refund
  for visibility, but the refund itself does not wait for human action.

### D13. PII redaction in logs
- **Conflict:** `CLAUDE.md` §4 requires address stripping (ZIP + street name
  only at info level; full address debug-only behind env flag);
  `src/lib/logger.ts` has no redaction.
- **Resolution:** Lands in PR2 alongside the env work, not a separate PR.

### D14. Inngest tier
- **Conflict:** None in the docs; question was whether to start paid.
- **Resolution:** Free tier. Re-evaluate at 100 reports/month or first
  observability gap, whichever comes first.

### D15. Prompt-cache warm-up cron
- **Conflict:** `CLAUDE.md` §11 flags cache eviction during low traffic;
  question was whether to ship a warm-up now.
- **Resolution:** Wait. Adding a synthetic cron during the eval-driven phase
  burns tokens for no reason. Revisit at soft launch.

### D16. Greenwich St SW ground truth
- **Resolution:** Cameron authors the JSON fixture personally. Dev drafts
  the structural skeleton from scraped data so Cameron has a starting point
  to correct, but red flags, severities, and known unpermitted findings
  come from Cameron's head. **PR7 is blocked on Cameron, not on the dev.**
  Budget: ~2 hours of Cameron's time.

### D17. Repo layout (`src/` prefix)
- **Conflict:** `CLAUDE.md` §3 prescribed root-level `/app /components /lib`;
  repo uses Next.js `src/` layout (`src/app`, `src/components`, `src/lib`).
- **Resolution:** Keep the `src/` layout. `CLAUDE.md` §3 updated to use the
  `src/` prefix. No code move.

### D18. Barrel files
- **Conflict:** `CLAUDE.md` §4 forbids barrel files; `src/lib/accela/index.ts`
  exists.
- **Resolution:** Grandfathered. Remove opportunistically when the file is
  touched for other reasons. Do not write new barrel files.
