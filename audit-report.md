# Design & Usability Audit — WA ESSB 5814 Triage Tool

**Target:** `https://wa-5814-triage.aychdee555.workers.dev`  
**Audit Date:** December 22, 2026 (read-only; zero app files modified)  
**Evidence:** 6 full-page screenshots in [`audit-screenshots/`](audit-screenshots/) + live computed DOM/CSS measurements + `public/index.html`, `public/styles.css`, `public/app.js`.

| Screenshot | Viewport | Full-Page CSS Size | State Captured |
| --- | --- | --- | --- |
| `01-desktop-landing.png` | `1440×900` | `1440×992` | Fresh load, zero clicks |
| `02-desktop-taxable-exact.png` | `1440×900` | `1440×2127` | Advertising & SEO → SEO/digital ads + `400 Broad St, Seattle 98109` + `$25,000` |
| `03-desktop-exempt-ziponly.png` | `1440×900` | `1440×2079` | Advertising & SEO → Print/billboard (`Service B&O Only`) + `98109` only |
| `04-desktop-error-state.png` | `1440×900` | `1440×1959` | Invalid WA ZIP `90210` |
| `05-mobile-landing.png` | `390×844` | `390×1544` | Fresh iPhone-width load |
| `06-mobile-verdict-and-rate.png` | `390×844` | `390×3277` | Advertising & SEO → SEO/digital ads + `400 Broad St, Seattle 98109` + `$25,000` |

---

## 1. First-3-Second Trust (Above the Fold)

- **What already passes:** In `01-desktop-landing.png` and `05-mobile-landing.png`, the `Last verified: 2026-12-22` badge, `Effective Oct 1, 2025` badge, title (`WA ESSB 5814 Sales Tax & B&O Triage`), and non-blocking `Contract date` toggle appear immediately with no pop-ups or login gate.
- **No clickable official source in the header:** `Last verified: 2026-12-22` is a static `<span>` pill, and the `<h1>` / subtitle never cite `Laws of 2025, Ch. 422` or show `dor.wa.gov` / `webgis.dor.wa.gov` above the fold. A skeptical CPA has to scroll to the footer (`y: 917+` on desktop, `y: 1432+` on mobile) or click through Step 2 to see that data comes from official WA DOR URLs.
- **Wrong visual anchor on landing (`01-desktop-landing.png`):** Before the user clicks anything, the loudest element on the entire `1440×900` screen is the full-width, `714×46px` dark-green (`#0f5c4d`) `Calculate WA Tax & Code` button inside Step 3 (`y: 840`). Meanwhile, Step 2 sits between Steps 1 and 3 as a `92px` empty stub box reading `"Select a service category above to see matching scenarios."` First-time visitors are drawn straight to the bottom form instead of Click 1.
- **Unclear out-of-state scope:** The single line `"Buyer in Washington — out-of-state buyers follow WA destination sourcing rules."` gives no hint whether an Oregon, California, or Texas vendor billing a WA client should use this page.
- **No live-source badge on Step 3:** Step 3 says `"Live WA Destination Rate"` without naming `webgis.dor.wa.gov/webapi/AddressRates.aspx` or clarifying that zero user data is stored.

---

## 2. Visual Hierarchy & Typography

- **Silent CSS bug breaks button fonts and weights (`public/styles.css`):** `.seg-btn`, `.cat-card`, `.chip`, `.btn-primary`, and `.btn-secondary` all use the invalid CSS shorthand `font: 600 .83rem/1.2 inherit;` (and `inherit` is invalid as a font-family token inside `font:`). Live computed styles in Chrome prove the browser drops the entire declaration:
  - `.seg-btn` active: computed `Arial`, `13.3333px`, `font-weight: 400` (intended `600`, system sans).
  - `.btn-secondary` (`Copy Invoice Note`): computed `13.3333px`, `font-weight: 400` (intended `600`, `.88rem`).
  - That single bug makes the primary toggle, submit button, and copy button look like raw default HTML controls.
- **Contrast ratios (WCAG 2.1 AA — all pass):**
  - `#0f172a` H1 on `#f6f8fa`: **16.77:1**
  - `#475569` muted text on `#f6f8fa` / `#ffffff` / `#fbfcfd`: **7.12:1 / 7.58:1 / 7.38:1**
  - `#475569` on `#eef2f6` (`Effective Oct 1, 2025`) and `#f1f5f9` (inactive toggle): **6.74:1 / 6.92:1**
  - `#0f5c4d` on `#e8f3f0` (`Last verified` / tax total): **6.96:1**
  - `#ffffff` on `#0f5c4d` (active toggle / submit button): **7.90:1**
  - `#b91c1c` on `#fef2f2` (taxable badge): **5.91:1**
  - `#166534` on `#f0fdf4` (exempt badge): **6.81:1**
  - `#78350f` on `#fffbeb` (bundled warning): **8.75:1**
  - No text fails WCAG AA contrast; contrast is not the problem.
- **Equal-weight box stacking inside `#verdict-card` (`02-desktop-taxable-exact.png`, `03-desktop-exempt-ziponly.png`):** Four full-width bordered boxes (`bo-shift`, `Pre-Oct 1, 2025 Contract Note`, `Bundled-Invoice Note`, `Exclusions & Sourcing Notes`) sit stacked inside another bordered box (`.verdict-card`) inside another bordered box (`.panel`). The eye sees 3 nested rectangles and 4 near-identical text boxes, drowning out the `13.12px` verdict pill at the top.
- **Default browser input styling and placeholder wording (`01-desktop-landing.png`):** All 4 inputs show plain gray `1px solid #b8c4d0` boxes with `"(optional)"` jammed inside placeholders (`"2500.00 (optional)"`, `"400 Broad St (optional, for rooftop rate)"`, `"Seattle (optional)"`) instead of placing `(optional)` on the label. That makes required vs. optional fields harder to scan once a user types into a box.
- **No numeric/code font differentiation:** The 4-digit My DOR location code (`1726`), reporting period (`Q42026`), and copyable invoice note render in the same sans-serif font as body text. Monospace + stronger size contrast makes tax codes verifiable at a glance.
- **Inline style leak in `public/app.js`:** The green `Exact match` banner sets `ok.style.background`, `ok.style.borderColor`, and `ok.style.color` directly in JS (lines 285–287) instead of a CSS class, making `@media print` or dark/high-contrast overrides brittle.
- **Minor card-heading imbalance:** `Custom Software & Websites` wraps to 2 bold lines + 3 muted lines in `01-desktop-landing.png` while adjacent cards are 1 bold line + 2–3 muted lines; switching internal flex alignment to uniform compact copy keeps all 6 cards aligned.

---

## 3. Verdict & Calculation Clarity

- **Direct contradiction on exempt verdicts (`03-desktop-exempt-ziponly.png`):** This is the single biggest trust bug on the site. After clicking `Print newspapers, radio/TV broadcast, fixed signage, or billboards` (`Service B&O Only` / `No Retail Sales Tax`), running Step 3 for `98109` still renders:
  - `Note: WA Retail Sales Tax 10.55% (Loc Code 1726, Q42026) — Source: WA DOR`
  - And if an invoice amount is present, it still computes `Estimated Sales Tax on $X: $Y` directly beneath a green exempt verdict. A business owner or bookkeeper will hesitate immediately: *"Is sales tax $0 or 10.55%?"*
- **Buried tax-dollar breakdown (`02-desktop-taxable-exact.png`):** On a `$25,000` invoice, the dollar result is a single wrapped line: `Estimated Sales Tax on $25,000.00: $2,637.50 (Total: $27,637.50)`. A 3-row ledger (`Subtotal` / `WA Retail Sales Tax (10.55%)` / `Invoice Total`) aligned right with tabular numerals takes under 1 second to read; the current sentence takes 3–4 seconds to parse.
- **Weak `Copy Invoice Note` output (`02-desktop-taxable-exact.png`):**
  - Current output: `WA Retail Sales Tax 10.55% (Loc Code 1726, Q42026) — Source: WA DOR`.
  - What is missing for a real invoice or client email: jurisdiction (`SEATTLE`), tax dollar amount (`$2,637.50` when entered), taxable vs. exempt status (`ESSB 5814`), and the date checked (`2026-12-22`).
  - Its preview sits at `12.64px` muted gray *below* the button (`Note: ...`), looking like a footnote instead of a framed copy-ready snippet.
- **Verdict badge is too small (`13.12px`):** For a `$2,637.50` tax decision on a `$25,000` contract, `Retail Sales Tax Required` and `Service B&O Only` should be a full-width or prominent header strip (`16px+` with a clear icon/wording like `YES — Charge Retail Sales Tax` vs. `NO — Service B&O Only (Unless Bundled)`), not a small rounded tag.
- **Error state works clearly (`04-desktop-error-state.png`):** `Zipcode is invalid for WA State.` inside the red box plus `Look up directly on WA DOR Tax Rate Lookup` reads plainly and leaves zero ambiguity. One small friction: on `04-desktop-error-state.png`, the previous `$25,000` was cleared when typing `90210`; keeping the error banner tight beside the ZIP input or clearing stale `.disclaimer` notes works properly already (no stale tax numbers leak).

---

## 4. Print / Save / Handoff Value

- **Zero `@media print` rules:** Verified live via `document.styleSheets` — `printRules: []`. Pressing `Ctrl+P` / `Save as PDF` outputs the entire interactive shell: all 6 category cards (5 irrelevant), unselected scenario chips, empty form inputs, the full-width `Calculate WA Tax & Code` button, and hides the actual `https://dor.wa.gov/...` URLs behind button labels (`ESSB 5814 — Advertising Services IGS`).
- **No `Print / Save PDF Summary` button or timestamped proof header:** An agency owner handing proof to a client or bookkeeper gets no `"Prepared Dec 22, 2026 · Source: WA DOR"` record header summarizing *selected category, scenario, contract date, verdict, B&O shift, rate, Loc Code, and full DOR URLs*.
- **Zero URL query-string state:** Verified live after clicking through Advertising & SEO → Print/billboard → `98109`: `window.location.href` stays `https://wa-5814-triage.aychdee555.workers.dev/`. A user cannot bookmark or paste a link to a specific scenario (for example `?cat=advertising&sc=digital_seo&contract=pre`) into Slack, an email to a CPA, or a Reddit reply.

---

## 5. Mobile Ergonomics (`390×844`)

- **Tap targets below `44px` minimum (live measured rects on `390×844`):**
  - `.seg-btn` (`On / after Oct 1, 2025` / `Before Oct 1, 2025`): **`152×40px`** (4px short).
  - `.link-btn` (WA DOR IGS / Penalty Relief / Hub links): **`275×40px`** (4px short).
  - `.btn-secondary` (`Copy Invoice Note`): **`135×42px`** (2px short).
  - Passing targets: `.cat-card` (`157×135px`), `.chip` (`324×52px`), `#zip-input` (`324×44px`), `#rate-submit` (`324×46px`).
- **Severe scroll fatigue (`05-mobile-landing.png` → `06-mobile-verdict-and-rate.png`):**
  - Fresh load height: `1,544px` (~1.8 screens).
  - After Click 1 + Click 2 + Click 3: **`3,277px` (~3.9 iPhone screens)**.
  - `#step-1` spans `y: 328–822`. Clicking a category populates `#scenario-list` at `y: 889` (completely **below the fold** of an `844px` viewport) with no `scrollIntoView`.
  - `#verdict-card` alone is **`1,058px` tall** (`y: 1075–2133`) — taller than an entire iPhone screen — pushing Step 3 down to `y: 2164` and the rate result to `y: 2616–3134`.
  - Adding a compact `"Jump to Step 3 (Calculate Rate)"` button inside the Verdict Card and smooth-scrolling to newly opened `#step-2` / `#verdict-card` / `#rate-result` eliminates manual thumb scrolling.
- **Keyboard input types (pass):**
  - `#zip-input`: `inputmode="numeric"`, `pattern="[0-9]{5}"`, `maxlength="5"`, `autocomplete="postal-code"`.
  - `#amount-input`: `inputmode="decimal"`.
- **No horizontal overflow:** `scrollWidth === clientWidth === 390` in both mobile states.

---

## Top 5 Highest-Impact Upgrades (No Code Yet)

| # | Exact Change | Why It Increases Trust / Usefulness | Files Touched |
| --- | --- | --- | --- |
| 1 | **Make Step 3 aware of the selected verdict:** On `EXEMPT_SERVICE_BO`, label the dollar line `"If bundled / taxable instead (reference only): $X"`, add a clear `"Do not charge sales tax unless bundled"` banner, and switch `Copy Invoice Note` to an exempt note (`ESSB 5814 — Exempt / Service B&O Only; Loc Code 1726, Q42026`). On `TAXABLE_RETAIL`, upgrade the tax output to a 3-row ledger (`Subtotal`, `WA Sales Tax`, `Total`) + framed preview including jurisdiction (`SEATTLE`), dollar tax, and `checked YYYY-MM-DD`. | Eliminates the `03-desktop-exempt-ziponly.png` contradiction (`Service B&O Only` next to `WA Retail Sales Tax 10.55%`) and makes the copy-paste note immediately usable on real invoices and client emails. | `public/app.js`, `public/styles.css` |
| 2 | **Fix invalid `font:` shorthand + sharpen visual hierarchy:** Replace `font: <w> <s>/<lh> inherit` with explicit `font-family: inherit; font-size; font-weight; line-height;`; apply monospace (`ui-monospace`) to `1726` / `Q42026` / copyable note; turn the verdict badge into a prominent header banner (`16px+`); move `Exact match` inline styles into a CSS class; move `(optional)` out of placeholders into labels; reduce nested border boxes inside `#verdict-card` by using subtle top rules instead of 4 bordered boxes; mute Step 3 until Step 2 is selected (or collapse empty Step 2 stub). | Fixes real browser font-fallback bug (buttons currently render Arial 13.3px weight 400), cuts `#verdict-card` mobile height, and stops the landing screen's bottom button from distracting from Click 1. | `public/styles.css`, `public/index.html`, `public/app.js` |
| 3 | **Add `@media print` invoice-proof sheet + `Print / Save PDF` button:** Hide unselected category cards, unselected chips, input controls, and submit button during print; print a crisp timestamped summary (`Prepared YYYY-MM-DD · Source: WA DOR ESSB 5814`), active verdict, B&O shift, rate/code ledger, and full visible `https://dor.wa.gov/...` URLs after each link label. | Lets a small business owner or agency save a defensible one-page PDF for their bookkeeper, client file, or audit binder without screenshots. | `public/styles.css`, `public/app.js` |
| 4 | **Add shareable URL state + header authority line:** Sync `?cat=&sc=&contract=&zip=` via `history.replaceState` so refreshing or sharing a link restores the exact category, scenario, and contract date; make `Last verified: 2026-12-22` link to the WA DOR hub and add a compact above-the-fold line citing `Laws of 2025, Ch. 422 · Live rates via webgis.dor.wa.gov` with a plain 1-line out-of-state vendor note. | Proves official sourcing in the first 3 seconds and lets CPAs, bookkeepers, and Reddit commenters share direct links to an exact answer. | `public/index.html`, `public/app.js`, `public/styles.css` |
| 5 | **Bring mobile tap targets to `≥44px` and reduce scroll friction:** Increase `.seg-btn`, `.link-btn`, and `.btn-secondary` `min-height` to `44px`; smoothly scroll `#step-2` / `#verdict-card` / `#rate-result` into view on click; add a `"Calculate Rate for This Service ↓"` link inside `#verdict-card` on mobile. | Eliminates sub-44px tap misses and cuts blind scrolling across the `3,277px` active mobile page. | `public/styles.css`, `public/app.js` |

*(Zero changes needed to `src/index.ts` or `public/data/rules.json`.)*

---

## Keep As-Is (Do Not Touch)

| Element | Why Keep It |
| --- | --- |
| `src/index.ts` edge proxy & 24h `caches.default` | Returns `code:"2"`/`"5"`/`"9"` reliably from Cloudflare edge with 4s timeout, 16 KB cap, and `502` fallback. |
| `public/data/rules.json` & `scripts/validate-rules.mjs` | Covers all 6 ESSB 5814 categories, 22 scenarios, July 1, 2026 notices, and 100% live-verified HTTP `200` WA DOR URLs. |
| Palette & WCAG AA contrast ratios | Every text/background pair already measures `5.91:1` to `16.77:1` — no color overhaul needed. |
| Desktop Step 3 6-column form grid | `ZIP` + `Amount` (50/50) over `Street Address` (`472px`) + `City` (`231px`) aligns with zero orphan row and zero mobile overflow. |
| Input keyboard attributes (`inputmode="numeric"` / `"decimal"`) | Already triggers the right iPhone keypads; `autocomplete` tokens are already set. |
| Zero-login, zero-modal, zero-cookie architecture & `dor-watch.yml` | Keeps hosting at `$0/mo`, load time instant, and Monday link monitoring automated. |
| `04-desktop-error-state.png` invalid ZIP handling | `Zipcode is invalid for WA State.` + direct `webgis.dor.wa.gov/taxratelookup/` link reads unambiguously. |
