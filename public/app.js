const FALLBACK_URL = "https://webgis.dor.wa.gov/taxratelookup/";

const VERDICT_META = {
  TAXABLE_RETAIL: {
    label: "YES — Charge WA Retail Sales Tax",
    bannerClass: "verdict-banner--taxable",
    statusClass: "verdict-status--taxable",
  },
  EXEMPT_SERVICE_BO: {
    label: "NO — Service & Other B&O Only (Unless Bundled)",
    bannerClass: "verdict-banner--exempt",
    statusClass: "verdict-status--exempt",
  },
  MIXED_REVIEW: {
    label: "MIXED — Review WA DOR Guidance Before Billing",
    bannerClass: "verdict-banner--mixed",
    statusClass: "verdict-status--mixed",
  },
};

const state = {
  rules: null,
  contractTiming: "post",
  selectedCategoryId: null,
  selectedScenarioId: null,
  lastRate: null,
};

const els = {
  printHeader: document.getElementById("print-header"),
  lastVerified: document.getElementById("last-verified"),
  footerHubLink: document.getElementById("footer-hub-link"),
  step2: document.getElementById("step-2"),
  step3: document.getElementById("step-3"),
  categoryGrid: document.getElementById("category-grid"),
  loadError: document.getElementById("load-error"),
  scenarioHint: document.getElementById("scenario-hint"),
  scenarioList: document.getElementById("scenario-list"),
  verdictCard: document.getElementById("verdict-card"),
  rateForm: document.getElementById("rate-form"),
  zipInput: document.getElementById("zip-input"),
  addrInput: document.getElementById("addr-input"),
  cityInput: document.getElementById("city-input"),
  amountInput: document.getElementById("amount-input"),
  rateSubmit: document.getElementById("rate-submit"),
  rateResult: document.getElementById("rate-result"),
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function linkEl(className, href, text) {
  const a = el("a", className, text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

function todayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatPct(rate) {
  return `${(rate * 100).toFixed(2)}%`;
}

function formatUsd(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

function scrollIfMobile(target) {
  if (!target || typeof window.matchMedia !== "function") return;
  if (!window.matchMedia("(max-width: 640px)").matches) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

function updatePrintHeader() {
  if (!els.printHeader) return;
  els.printHeader.textContent =
    `WA ESSB 5814 Triage Summary · Prepared ${todayIsoDate()} · Deterministic WA DOR Rule Lookup (Not Legal or Tax Advice)`;
}

function syncUrlState() {
  const params = new URLSearchParams();
  if (state.selectedCategoryId) params.set("cat", state.selectedCategoryId);
  if (state.selectedScenarioId) params.set("sc", state.selectedScenarioId);
  if (state.contractTiming === "pre") params.set("contract", "pre");
  const zip = els.zipInput.value.trim();
  if (/^\d{5}$/.test(zip)) params.set("zip", zip);
  const query = params.toString();
  const nextUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
  window.history.replaceState(null, "", nextUrl);
}

function getSelectedCategory() {
  return state.rules?.categories.find((c) => c.id === state.selectedCategoryId) ?? null;
}

function getSelectedScenario(category) {
  if (!category) return null;
  return category.scenarios.find((s) => s.id === state.selectedScenarioId) ?? null;
}

function getActiveVerdict() {
  const cat = getSelectedCategory();
  const sc = getSelectedScenario(cat);
  return sc ? sc.verdict : null;
}

function updateStepEmphasis() {
  const hasCategory = Boolean(state.selectedCategoryId);
  const hasScenario = Boolean(getSelectedScenario(getSelectedCategory()));
  els.step2.classList.toggle("panel--empty", !hasCategory);
  els.step3.classList.toggle("panel--muted-step", !hasScenario);
  els.rateSubmit.classList.toggle("btn-primary--quiet", !hasScenario);
}

function renderCategories() {
  els.categoryGrid.replaceChildren();
  for (const cat of state.rules.categories) {
    const btn = el("button", "cat-card");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(cat.id === state.selectedCategoryId));
    btn.append(el("strong", "", cat.label), el("span", "", cat.short_desc));
    btn.addEventListener("click", () => selectCategory(cat.id, { scroll: true }));
    els.categoryGrid.append(btn);
  }
}

function selectCategory(categoryId, { scroll = false } = {}) {
  state.selectedCategoryId = categoryId;
  state.selectedScenarioId = null;
  renderCategories();

  const category = getSelectedCategory();
  if (!category) return;

  els.scenarioHint.hidden = true;
  els.scenarioList.replaceChildren();
  for (const sc of category.scenarios) {
    const chip = el("button", "chip", sc.label);
    chip.type = "button";
    chip.setAttribute("aria-pressed", "false");
    chip.dataset.scenarioId = sc.id;
    chip.addEventListener("click", () => selectScenario(sc.id, { scroll: true }));
    els.scenarioList.append(chip);
  }

  els.verdictCard.hidden = true;
  els.verdictCard.replaceChildren();
  updateStepEmphasis();
  if (state.lastRate) renderRateSuccess(state.lastRate.data, state.lastRate.invoiceAmount);
  syncUrlState();
  if (scroll) scrollIfMobile(els.step2);
}

function selectScenario(scenarioId, { scroll = false } = {}) {
  state.selectedScenarioId = scenarioId;
  for (const chip of els.scenarioList.querySelectorAll(".chip")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.scenarioId === scenarioId));
  }
  updateStepEmphasis();
  renderVerdict();
  if (state.lastRate) renderRateSuccess(state.lastRate.data, state.lastRate.invoiceAmount);
  syncUrlState();
  if (scroll) scrollIfMobile(els.verdictCard);
}

function makePrintButton() {
  const btn = el("button", "btn-secondary", "Print / Save PDF Summary");
  btn.type = "button";
  btn.addEventListener("click", () => {
    updatePrintHeader();
    window.print();
  });
  return btn;
}

function renderVerdict() {
  const category = getSelectedCategory();
  const scenario = getSelectedScenario(category);
  if (!category || !scenario) {
    els.verdictCard.hidden = true;
    return;
  }

  const vMeta = VERDICT_META[scenario.verdict] ?? VERDICT_META.MIXED_REVIEW;
  const igsUrl = scenario.igs_url || category.igs_url;
  const meta = state.rules.meta;
  const isExempt = scenario.verdict === "EXEMPT_SERVICE_BO";
  const isPreOct = state.contractTiming === "pre";

  const nodes = [
    el("div", `verdict-banner ${vMeta.bannerClass}`, vMeta.label),
    el("h3", "verdict-title", `${category.label} — ${scenario.label}`),
    el("p", "verdict-summary", scenario.summary),
  ];

  const boSec = el("div", "verdict-section bo-grid");
  const beforeSpan = el("span");
  beforeSpan.append(el("strong", "", "B&O before Oct 1, 2025: "), document.createTextNode(scenario.bo_before));
  const afterSpan = el("span");
  afterSpan.append(el("strong", "", "After Oct 1, 2025: "), document.createTextNode(scenario.bo_after));
  const refSpan = el("span");
  refSpan.append(
    el("strong", "", "Reference rates: "),
    document.createTextNode(`${meta.bo_rates.retailing} vs. ${meta.bo_rates.service_and_other}`),
  );
  boSec.append(beforeSpan, afterSpan, refSpan);
  nodes.push(boSec);

  const preOctSec = el(
    "div",
    isPreOct ? "verdict-section pre-oct-active" : "verdict-section",
  );
  preOctSec.append(
    el(
      "strong",
      "",
      isPreOct
        ? "Pre-Oct 1, 2025 Contract Selected — Transition Check"
        : "Pre-Oct 1, 2025 Contract Note",
    ),
    document.createTextNode(scenario.pre_oct_2025_rule),
  );
  nodes.push(preOctSec);

  const bundleBox = el(
    "div",
    isExempt ? "bundled-warning bundled-warning--exempt" : "bundled-warning",
  );
  bundleBox.append(
    el(
      "strong",
      "",
      isExempt
        ? "Mixed / Bundled Invoice Warning (Important on Exempt Verdicts)"
        : "Bundled-Invoice Note",
    ),
    document.createTextNode(scenario.bundled_warning),
  );
  nodes.push(bundleBox);

  const exclusionSec = el("div", "verdict-section");
  exclusionSec.append(
    el("strong", "", "Exclusions & Sourcing Notes"),
    document.createTextNode(scenario.exclusion_notes),
  );
  nodes.push(exclusionSec);

  const linksRow = el("div", "links-row");
  linksRow.append(
    linkEl("link-btn", igsUrl, scenario.citation_anchor),
    linkEl("link-btn", meta.penalty_relief_url, "WA DOR Penalty Relief Program"),
    linkEl("link-btn", meta.dor_hub_url, "ESSB 5814 Hub"),
  );
  nodes.push(linksRow);

  const actionsRow = el("div", "verdict-actions no-print");
  const jump = el("a", "jump-link", "Jump to Step 3: Calculate Live Rate ↓");
  jump.href = "#step-3";
  jump.addEventListener("click", (e) => {
    e.preventDefault();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    els.step3.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    els.zipInput.focus({ preventScroll: true });
  });
  actionsRow.append(jump, makePrintButton());
  nodes.push(actionsRow);

  nodes.push(
    el(
      "p",
      "disclaimer",
      "Informational triage based on WA DOR Interim Guidance Statements — not legal, accounting, or tax advice. Confirm fact-specific edge cases against the official DOR guidance linked above.",
    ),
  );

  els.verdictCard.replaceChildren(...nodes);
  els.verdictCard.hidden = false;
  updatePrintHeader();
}

function renderRateError(message, fallbackUrl) {
  const errBox = el("div", "inline-error");
  errBox.append(el("p", "", message));
  const links = el("div", "links-row");
  links.append(
    linkEl("link-btn", fallbackUrl || FALLBACK_URL, "Look up directly on WA DOR Tax Rate Lookup"),
  );
  els.rateResult.replaceChildren(errBox, links);
  els.rateResult.hidden = false;
}

function buildInvoiceNote(data, invoiceAmount, verdict) {
  const pct = formatPct(data.rate);
  const locPart = data.jurisdiction
    ? `${data.jurisdiction} (Loc Code ${data.loccode}${data.period ? `, ${data.period}` : ""})`
    : `Loc Code ${data.loccode}${data.period ? ` (${data.period})` : ""}`;
  const checked = `Checked ${todayIsoDate()}`;

  if (verdict === "EXEMPT_SERVICE_BO") {
    return `WA ESSB 5814 — Exempt / Service & Other B&O Only (No Retail Sales Tax unless bundled) · Reference Loc Code ${data.loccode} (${data.jurisdiction ? `${data.jurisdiction}, ` : ""}${data.period || "Current"}) · ${checked} · Source: WA DOR`;
  }

  if (verdict === "MIXED_REVIEW") {
    const refAmt =
      invoiceAmount > 0
        ? ` (ref. ${formatUsd(invoiceAmount * data.rate)} if taxable on ${formatUsd(invoiceAmount)})`
        : "";
    return `WA ESSB 5814 — Mixed / Review DOR Guidance · Ref. Rate ${pct}${refAmt} — ${locPart} · ${checked} · Source: WA DOR`;
  }

  const amtPart =
    invoiceAmount > 0
      ? ` (${formatUsd(invoiceAmount * data.rate)} on ${formatUsd(invoiceAmount)})`
      : "";
  const statusTag = verdict === "TAXABLE_RETAIL" ? " · ESSB 5814 Taxable" : "";
  return `WA Retail Sales Tax ${pct}${amtPart} — ${locPart}${statusTag} · ${checked} · Source: WA DOR`;
}

function buildLedger(data, invoiceAmount, verdict) {
  const tax = invoiceAmount * data.rate;
  const total = invoiceAmount + tax;
  const pct = formatPct(data.rate);
  const isRef = verdict === "EXEMPT_SERVICE_BO" || verdict === "MIXED_REVIEW";

  const ledger = el("div", isRef ? "ledger ledger--reference" : "ledger");
  if (verdict === "EXEMPT_SERVICE_BO") {
    ledger.append(
      el("div", "ledger-heading", `Reference only — tax if bundled/taxable: ${formatUsd(tax)}`),
    );
  } else if (verdict === "MIXED_REVIEW") {
    ledger.append(
      el("div", "ledger-heading", "Reference estimate (if taxable portion applies)"),
    );
  }

  const rows = [
    ["Subtotal", formatUsd(invoiceAmount), false],
    [
      verdict === "EXEMPT_SERVICE_BO"
        ? `If bundled / taxable (${pct})`
        : `WA Retail Sales Tax (${pct})`,
      formatUsd(tax),
      false,
    ],
    [isRef ? "Total if Taxable" : "Invoice Total", formatUsd(total), true],
  ];

  for (const [label, val, isTotal] of rows) {
    const row = el("div", isTotal ? "ledger-row ledger-total" : "ledger-row");
    row.append(el("span", "", label), el("span", "ledger-val", val));
    ledger.append(row);
  }
  return ledger;
}

function renderRateSuccess(data, invoiceAmount) {
  const fallback = data.fallback_url || state.rules?.meta.rate_fallback_url || FALLBACK_URL;

  if (data.code === "9") {
    state.lastRate = null;
    const hint = data.debughint || "ZIP code is invalid for WA State.";
    renderRateError(hint, fallback);
    return;
  }

  if (typeof data.rate !== "number") {
    state.lastRate = null;
    renderRateError("WA DOR returned an unexpected rate payload.", fallback);
    return;
  }

  const verdict = getActiveVerdict();
  const nodes = [];

  if (verdict === "TAXABLE_RETAIL") {
    nodes.push(
      el(
        "p",
        "verdict-status verdict-status--taxable",
        "Charge WA retail sales tax at the destination rate below.",
      ),
    );
  } else if (verdict === "EXEMPT_SERVICE_BO") {
    nodes.push(
      el(
        "p",
        "verdict-status verdict-status--exempt",
        "No retail sales tax applies to this standalone service (unless bundled with taxable work).",
      ),
    );
  } else if (verdict === "MIXED_REVIEW") {
    nodes.push(
      el(
        "p",
        "verdict-status verdict-status--mixed",
        "Mixed / fact-dependent — confirm taxable vs. exempt line items in WA DOR guidance before billing.",
      ),
    );
  } else {
    nodes.push(
      el(
        "p",
        "verdict-status verdict-status--neutral",
        "General WA destination rate — pick a service in Steps 1–2 above to confirm ESSB 5814 taxability.",
      ),
    );
  }

  const kpiGrid = el("div", "rate-kpi-grid");
  const kpis = [
    ["Combined Rate", formatPct(data.rate)],
    ["WA State Rate", typeof data.staterate === "number" ? formatPct(data.staterate) : "—"],
    ["Local Rate", typeof data.localrate === "number" ? formatPct(data.localrate) : "—"],
    ["My DOR Loc Code", data.loccode || "—"],
  ];
  for (const [label, value] of kpis) {
    const box = el("div", "kpi");
    box.append(el("span", "", label), el("strong", "", value));
    kpiGrid.append(box);
  }
  nodes.push(kpiGrid);

  const parts = [];
  if (data.jurisdiction) parts.push(`Jurisdiction: ${data.jurisdiction}`);
  if (data.period) parts.push(`Period: ${data.period}`);
  if (data.ptba) parts.push(`Transit: ${data.ptba}`);
  if (data.rta === "Y") parts.push("RTA: Yes");
  if (parts.length > 0) {
    nodes.push(el("p", "rate-detail", parts.join(" · ")));
  }

  if (invoiceAmount > 0) {
    nodes.push(buildLedger(data, invoiceAmount, verdict));
  }

  if (data.code === "5") {
    const warn = el("div", "bundled-warning");
    warn.append(
      el("strong", "", "ZIP-only match"),
      document.createTextNode(
        "ZIP-level estimate; enter a street address for exact rooftop tax boundary.",
      ),
    );
    nodes.push(warn);
  } else if (data.precision === "exact") {
    const ok = el("div", "match-exact");
    ok.append(
      el("strong", "", "Exact match"),
      document.createTextNode("Street-level WA DOR tax boundary confirmed."),
    );
    nodes.push(ok);
  }

  const noteText = buildInvoiceNote(data, invoiceAmount, verdict);
  const noteBox = el("div", "note-box");
  noteBox.append(
    el("div", "note-box-label", "Ready-to-paste invoice / email note"),
    el("p", "note-preview", noteText),
  );

  const actionRow = el("div", "action-row no-print");
  const copyBtn = el("button", "btn-secondary", "Copy Invoice Note");
  copyBtn.type = "button";
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(noteText);
      copyBtn.textContent = "Copied!";
    } catch {
      copyBtn.textContent = "Copy manually above";
    }
    setTimeout(() => {
      copyBtn.textContent = "Copy Invoice Note";
    }, 2200);
  });
  actionRow.append(copyBtn, makePrintButton());
  noteBox.append(actionRow);
  nodes.push(noteBox);

  els.rateResult.replaceChildren(...nodes);
  els.rateResult.hidden = false;
  updatePrintHeader();
}

async function handleRateSubmit(event) {
  event.preventDefault();
  const zip = els.zipInput.value.trim();
  const addr = els.addrInput.value.trim();
  const city = els.cityInput.value.trim();
  const rawAmt = els.amountInput.value.trim().replace(/[$,]/g, "");

  if (!/^\d{5}$/.test(zip)) {
    state.lastRate = null;
    renderRateError("Enter a valid 5-digit WA ZIP code (e.g., 98109).", FALLBACK_URL);
    return;
  }

  let invoiceAmount = 0;
  if (rawAmt.length > 0) {
    invoiceAmount = Number(rawAmt);
    if (!Number.isFinite(invoiceAmount) || invoiceAmount < 0) {
      state.lastRate = null;
      renderRateError("Invoice amount must be a valid non-negative number.", FALLBACK_URL);
      return;
    }
  }

  syncUrlState();

  const params = new URLSearchParams({ zip });
  if (addr) params.set("addr", addr);
  if (city) params.set("city", city);

  els.rateSubmit.disabled = true;
  els.rateSubmit.textContent = "Looking up WA DOR rate…";

  try {
    const res = await fetch(`/api/rate?${params.toString()}`);
    const data = await res.json();
    if (!res.ok || !data || data.ok !== true) {
      state.lastRate = null;
      const msg =
        data?.message ||
        "WA DOR live rate lookup failed. Use the official WA DOR tool directly.";
      renderRateError(msg, data?.fallback_url || FALLBACK_URL);
      return;
    }
    state.lastRate = data.code === "9" ? null : { data, invoiceAmount };
    renderRateSuccess(data, invoiceAmount);
    scrollIfMobile(els.rateResult);
  } catch {
    state.lastRate = null;
    renderRateError(
      "Could not reach the rate lookup endpoint. Use the official WA DOR tool directly.",
      FALLBACK_URL,
    );
  } finally {
    els.rateSubmit.disabled = false;
    els.rateSubmit.textContent = "Calculate WA Tax & Code";
  }
}

function restoreFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const contract = params.get("contract");
  if (contract === "pre") {
    state.contractTiming = "pre";
    for (const b of document.querySelectorAll(".seg-btn")) {
      b.setAttribute("aria-pressed", String(b.dataset.contract === "pre"));
    }
  }

  const zip = (params.get("zip") ?? "").trim();
  if (/^\d{5}$/.test(zip)) {
    els.zipInput.value = zip;
  }

  const catId = params.get("cat");
  if (catId && state.rules?.categories.some((c) => c.id === catId)) {
    selectCategory(catId, { scroll: false });
    const cat = getSelectedCategory();
    const scId = params.get("sc");
    if (scId && cat?.scenarios.some((s) => s.id === scId)) {
      selectScenario(scId, { scroll: false });
    }
  }
}

async function init() {
  updatePrintHeader();

  for (const btn of document.querySelectorAll(".seg-btn")) {
    btn.addEventListener("click", () => {
      state.contractTiming = btn.dataset.contract === "pre" ? "pre" : "post";
      for (const b of document.querySelectorAll(".seg-btn")) {
        b.setAttribute("aria-pressed", String(b === btn));
      }
      renderVerdict();
      syncUrlState();
    });
  }

  els.zipInput.addEventListener("input", () => {
    if (/^\d{5}$/.test(els.zipInput.value.trim())) {
      syncUrlState();
    }
  });

  els.rateForm.addEventListener("submit", handleRateSubmit);

  try {
    const res = await fetch("/data/rules.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.rules = await res.json();
    els.lastVerified.textContent = `WA ESSB 5814 · VERIFIED ${state.rules.meta.last_verified} ↗`;
    els.lastVerified.href = state.rules.meta.dor_hub_url;
    els.footerHubLink.href = state.rules.meta.dor_hub_url;
    renderCategories();
    restoreFromUrl();
  } catch {
    els.loadError.textContent =
      "Unable to load ESSB 5814 rules right now. Refresh the page or visit dor.wa.gov directly.";
    els.loadError.hidden = false;
  }
}

init();
