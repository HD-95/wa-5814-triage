# MVP Spec — WA ESSB 5814 Services Sales Tax & B&O Triage Tool

**Target Idea:** #1 from `shortlist.md` (Score: 24/30)  
**Target Build Window:** 1 weekend on a 2022 MacBook Air (M2)  
**Hosting Cost:** \$0/mo (Cloudflare Workers with Static Assets, free tier; optional ~\$10/yr custom domain)  
**Spec Date:** December 22, 2026

---

## Verified Live Upstream Sources (Checked December 22, 2026)

- **WA DOR ESSB 5814 Hub (HTTP 200 HTML):** https://dor.wa.gov/taxes-rates/retail-sales-tax/services-newly-subject-retail-sales-tax
- **Verified Official Guidance URLs** (all prefixed with `https://dor.wa.gov`):
  - `https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-advertising-services`
  - `https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-custom-software`
  - `https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-custom-website-development-services`
  - `https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-das-exclusions-and-definition-retail`
  - `https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-information-technology-services`
  - `https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-investigation-security-security`
  - `https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-live-presentations`
  - `https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-temporary-staffing-services`
  - `https://dor.wa.gov/taxes-rates/retail-sales-tax/services-newly-subject-retail-sales-tax/essb-5814-penalty-relief-program`
- **Verified Zero-Key WA DOR XML Rate API (HTTP 200 `text/xml`):**
  - Endpoint: `https://webgis.dor.wa.gov/webapi/AddressRates.aspx?output=xml&addr=<addr>&city=<city>&zip=<zip>`
  - Exact street match (`code="2"`): returns `<response loccode="1726" localrate=".0405" rate=".1055" code="2">`, `<addressline ... period="Q42026" rta="Y" ptba="King PTBA" />`, and `<rate name="SEATTLE" code="1726" staterate=".0650" localrate=".0405" />`.
  - ZIP-only match (`code="5"`): returns `loccode="1726"`, `localrate=".0405"`, `rate=".1055"`, `code="5"` (lower precision; UI must warn user to enter a street address for exact rooftop boundary).
  - Invalid / non-WA ZIP (`code="9"`): returns `loccode="-1" localrate="-1" rate="-1" code="9" debughint="Zipcode is invalid for WA State."` (UI surfaces `debughint` directly).

---

## 1. Exact Minimal Folder Structure & Edge Stack

**Platform:** Cloudflare Workers with Static Assets (`wrangler.jsonc` with `assets.directory: "./public"`). Zero framework, zero bundler bloat, single `npx wrangler deploy` from M2 MacBook Air.

```text
wa-5814-triage/
├── wrangler.jsonc              # Workers + Static Assets config, compatibility_date, observability + traces
├── package.json                # devDependencies only: wrangler, typescript, @cloudflare/workers-types
├── tsconfig.json               # Strict TypeScript config
├── worker-configuration.d.ts   # Generated via `npx wrangler types` (never hand-write Env)
├── src/
│   └── index.ts                # Single edge handler for GET /api/rate (WA DOR XML -> JSON + 24h edge cache)
├── public/
│   ├── index.html              # Single-page semantic HTML (zero modals, zero login, zero cookies)
│   ├── styles.css              # Minimal mobile-first CSS (<4 KB)
│   ├── app.js                  # Vanilla ES module state machine + optional /api/rate fetch (<8 KB)
│   └── data/
│       └── rules.json          # Static ESSB 5814 decision tree + verified DOR IGS URLs (<12 KB)
└── .github/
    └── workflows/
        └── dor-watch.yml       # Weekly free GitHub Actions cron diffing WA DOR hub IGS links -> opens Issue
```

### Key Configuration (`wrangler.jsonc`)

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "wa-5814-triage",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-22",
  "assets": {
    "directory": "./public"
  },
  "observability": {
    "enabled": true,
    "traces": {
      "enabled": true
    }
  }
}
```

### Worker Implementation Guardrails (`src/index.ts`)

- **Route:** Handles `GET /api/rate?zip=98109&addr=...&city=...` only; returns 404 JSON for unknown `/api/*` paths. Static assets serve directly from Cloudflare's edge (free and unlimited).
- **Input Validation:** Strict ZIP regex (`/^\d{5}$/`); trim and length-cap `addr` (≤120 chars) and `city` (≤60 chars); reject malformed requests with 400.
- **Resilience & Safety:** `AbortSignal.timeout(4000)` on upstream fetch; enforce max upstream body size (16 KB) before parsing XML attributes so malformed/unexpected payloads cannot exhaust memory; return structured JSON errors (502) with fallback URL `https://webgis.dor.wa.gov/taxratelookup/`.
- **Edge Caching:** Store normalized 200 JSON responses in `caches.default` for `86400s` (24 hours) using `ctx.waitUntil(cache.put(...))` (never destructure `ctx`).
- **Types & Logging:** Use generated `Env` from `npx wrangler types` (no `any`), structured JSON logs (`console.log(JSON.stringify({...}))`), and no module-level mutable request state.
- **Free-Tier Budget:** Static asset requests are free/unlimited; `/api/rate` runs well within Workers Free Tier (100,000 requests/day, 10 ms CPU/request).

---

## 2. Data Schema (`public/data/rules.json`) & <10 Min/Month Update Workflow

**Why Static JSON beats Cloudflare D1:** The entire ESSB 5814 ruleset is ~20 scenarios (<12 KB). Using D1 adds SQL migrations, binding management, and unnecessary database round-trips with zero benefit. A single committed JSON file gives 0 ms read latency, clean Git diffs, and 1-tap edits from either your MacBook Air or the GitHub mobile app.

### Schema & Concrete Example

```json
{
  "meta": {
    "last_verified": "2026-12-22",
    "effective_date": "2025-10-01",
    "dor_hub_url": "https://dor.wa.gov/taxes-rates/retail-sales-tax/services-newly-subject-retail-sales-tax",
    "penalty_relief_url": "https://dor.wa.gov/taxes-rates/retail-sales-tax/services-newly-subject-retail-sales-tax/essb-5814-penalty-relief-program",
    "rate_fallback_url": "https://webgis.dor.wa.gov/taxratelookup/",
    "bo_rates": {
      "service_and_other": "Service & Other B&O (check WA DOR tier)",
      "retailing": "Retailing B&O (0.471%)"
    }
  },
  "categories": [
    {
      "id": "advertising",
      "label": "Advertising & SEO",
      "short_desc": "Ad design, SEO, campaign management, media placement",
      "igs_url": "https://dor.wa.gov/laws-rules/interim_guidance_statements/interim-guidance-statement-regarding-changes-made-essb-5814-advertising-services",
      "scenarios": [
        {
          "id": "digital_seo",
          "label": "SEO, paid search/social management, or digital ad campaigns",
          "verdict": "TAXABLE_RETAIL",
          "bo_before": "Service & Other B&O",
          "bo_after": "Retailing B&O + Retail Sales Tax",
          "summary": "Digital advertising design, placement, campaign planning, lead generation, and SEO services are subject to WA retail sales tax starting Oct 1, 2025.",
          "exclusion_notes": "Pure pass-through ad spend paid as an agent may qualify for separate treatment—verify against the DOR IGS before excluding.",
          "bundled_warning": "If bundled with non-taxable advisory on one lump-sum invoice, break out line items separately.",
          "pre_oct_2025_rule": "If executed as a written contract before Oct 1, 2025, check WA DOR existing-contract transition guidance before billing.",
          "citation_anchor": "ESSB 5814 — Advertising Services IGS"
        },
        {
          "id": "print_billboard",
          "label": "Print newspapers, radio/TV broadcast, or static billboards",
          "verdict": "EXEMPT_SERVICE_BO",
          "bo_before": "Service & Other B&O",
          "bo_after": "Service & Other B&O (No Retail Sales Tax)",
          "summary": "Statutory exclusions cover traditional print newspapers, radio/TV broadcasting, and outdoor billboard advertising.",
          "exclusion_notes": "Confirm no digital campaign design, analytics dashboard, or custom web landing page is bundled into the same fee.",
          "bundled_warning": "Warning: Combining exempt print/billboard work with taxable digital/creative services in one non-itemized price can make the entire invoice taxable.",
          "pre_oct_2025_rule": "Unchanged if strictly within the excluded media categories.",
          "citation_anchor": "ESSB 5814 — Advertising Services IGS"
        }
      ]
    }
  ]
}
```

### Field Reference

- `verdict`: Strict enum — `"TAXABLE_RETAIL"` | `"EXEMPT_SERVICE_BO"` | `"MIXED_REVIEW"`.
- `categories[]`: 6 top-level categories (`it_support`, `custom_software_web`, `advertising`, `live_presentations`, `temp_staffing`, `security_investigations`), each with 2–4 crisp `scenarios[]` plus a link to its official IGS doc.

### Monthly Update Runbook (<10 Minutes / Month)

1. **Automated Check (0 min/wk when quiet):** Every Monday, `.github/workflows/dor-watch.yml` fetches `https://dor.wa.gov/taxes-rates/retail-sales-tax/services-newly-subject-retail-sales-tax`, extracts all `/interim_guidance_statements/` and `/services-newly-subject-retail-sales-tax/` links, diffs them against the committed snapshot list, and opens a GitHub Issue only when links are added, removed, or renamed.
2. **Edit Affected Node (5–8 min):** If an Issue opens, read the changed WA DOR page, update the affected scenario in `public/data/rules.json`, and bump `meta.last_verified`.
3. **Validate & Ship (1 min):** Run a 20-line Node check (`npm run validate`: parses JSON, checks allowed verdict values, confirms zero broken URLs) and run `git push` (or `npx wrangler deploy`) — live worldwide in ~15 seconds.

---

## 3. Exact User Flow (≤ 3 Clicks to Answer — No Login, No Pop-Ups)

- **Default Assumptions Shown Inline (Editable via Plain Toggle, Not Blocking):**
  - Contract date: On or after Oct 1, 2025 (1-tap toggle to Before Oct 1, 2025)
  - Buyer location: Washington (brief note: out-of-state buyers follow WA destination sourcing rules)
- **Click 1 — Pick Service Category:** User clicks 1 of 6 category cards (IT / Tech Support, Custom Software & Websites, Advertising & SEO, Live Presentations, Temporary Staffing, Security & Investigations).
- **Click 2 — Pick Exact Scenario -> Instant Taxability Verdict:** User clicks the matching sub-scenario chip (e.g., SEO / digital ad campaigns vs. Print / billboard / radio-TV). The verdict panel renders immediately on Click 2 with:
  - Color-coded badge: Retail Sales Tax Required / Service B&O Only / Mixed — Check IGS
  - B&O classification shift (Service & Other -> Retailing B&O)
  - Pre-Oct 1, 2025 contract transition note
  - Mandatory bundled-invoice warning (especially prominent on exempt verdicts)
  - Direct link to the exact WA DOR Interim Guidance Statement + Penalty Relief Program link
- **Click 3 (Optional) — Live Destination Rate & My DOR Location Code:** User types buyer WA ZIP (plus optional street address + city + invoice amount) and clicks **"Calculate WA Tax & Code"**.
  - Calls `GET /api/rate` and displays:
    - Combined tax rate (e.g., 10.55%), split (6.50% WA state + 4.05% local), period (`Q42026`), and 4-digit My DOR Location Code (`1726`)
    - Exact sales tax dollars if an invoice amount was entered
    - Precision badge: if `code === "5"` (ZIP-only match), show amber warning: *"ZIP-level estimate; enter a street address for exact rooftop tax boundary."*
    - Error / invalid ZIP: if `code === "9"`, show `debughint` directly; if upstream fails, render a 1-click handoff to `https://webgis.dor.wa.gov/taxratelookup/`
    - 1-click **"Copy Invoice Note"** button copying: `WA Retail Sales Tax 10.55% (Loc Code 1726, Q42026) — Source: WA DOR`

**Click count:** 2 clicks for the taxability verdict; 3 clicks for verdict + live destination rate & My DOR location code.

---

## 4. Organic Launch Plan (1 Paragraph)

Monitor fresh ESSB 5814 questions in `r/taxpros`, `r/msp`, `r/smallbusiness`, `r/SeattleWA`, and `r/webdev`, and avoid promotional top-level launch posts that trigger self-promo bans. Whenever someone asks whether a specific line item (like SEO retainers, Zoom workshops, IT support tickets, or custom web work) is now taxable or asks which sales-tax rate to put on an invoice, reply first with a complete, standalone plain-English answer quoting the exact WA DOR Interim Guidance Statement so the comment is useful on its own. Only at the bottom—when the question directly involves classifying a service or finding a buyer's rate/code—add one understated line: *"I put together a free, no-login, ad-free WA 5814 triage page that pulls live webgis.dor.wa.gov rates and location codes if you want to double-check a specific invoice."*

---

## 5. Top 2 Weakest Assumptions That Could Break in Production

1. **WA DOR's unauthenticated `AddressRates.aspx` XML endpoint stays reachable from Cloudflare edge IPs without throttling or schema drift.**  
   *Failure mode:* State GIS portals frequently block/throttle shared cloud egress IPs or rename XML attributes (`code`, `loccode`, `rate`, `period`) during maintenance windows—silently breaking Step 3 for every user.  
   *Mitigation built into MVP:* Cache every normalized lookup for 24 hours via `caches.default`, cap upstream timeout at 4 seconds and response size at 16 KB, log structured upstream status codes in Workers Logs, and fail gracefully to a direct link to `https://webgis.dor.wa.gov/taxratelookup/` so Clicks 1–2 (taxability triage) keep working at 100%.

2. **Real-world B2B invoices fit cleanly into single-service buckets while WA DOR is still converting Interim Guidance Statements into permanent WAC rules.**  
   *Failure mode:* Agencies, MSPs, and consultants routinely bundle taxable services (e.g., custom website edits or SEO) with non-taxable advisory retainers on a single lump-sum invoice. Under Washington's bundled-transaction rules, a single taxable line item can taint the whole invoice—so a user trusting a green "Exempt" badge without reading the caveats could under-collect sales tax and face audit exposure. Rule nuances can also shift as DOR finalizes rulemaking.  
   *Mitigation built into MVP:* Show a permanent "Mixed / Bundled Invoice" warning banner on every exempt verdict, display `Last verified: YYYY-MM-DD` above the fold, avoid "legal advice" language, and link directly to the underlying WA DOR Interim Guidance Statement on every result card.
