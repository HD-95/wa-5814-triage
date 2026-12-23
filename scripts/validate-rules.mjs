import fs from "node:fs";
import path from "node:path";

const RULES_PATH = path.resolve("public/data/rules.json");
const ALLOWED_VERDICTS = new Set([
  "TAXABLE_RETAIL",
  "EXEMPT_SERVICE_BO",
  "MIXED_REVIEW",
]);
const REQUIRED_CATEGORIES = [
  "it_support",
  "custom_software_web",
  "advertising",
  "live_presentations",
  "temp_staffing",
  "security_investigations",
];
const REQUIRED_META_KEYS = [
  "last_verified",
  "effective_date",
  "dor_hub_url",
  "penalty_relief_url",
  "rate_fallback_url",
  "bo_rates",
];
const REQUIRED_SCENARIO_KEYS = [
  "id",
  "label",
  "verdict",
  "bo_before",
  "bo_after",
  "summary",
  "exclusion_notes",
  "bundled_warning",
  "pre_oct_2025_rule",
  "citation_anchor",
];

function isValidDorUrl(value) {
  if (typeof value !== "string" || value.length === 0) return false;
  if (/\s/.test(value) || value.includes("\uFFFD")) return false;
  return (
    value.startsWith("https://dor.wa.gov/") ||
    value.startsWith("https://webgis.dor.wa.gov/")
  );
}

const errors = [];
let raw;
try {
  raw = fs.readFileSync(RULES_PATH, "utf8");
} catch (err) {
  console.error(`FAIL: Cannot read ${RULES_PATH}: ${err.message}`);
  process.exit(1);
}

const byteSize = Buffer.byteLength(raw, "utf8");
if (raw.includes("\uFFFD")) {
  errors.push("rules.json contains replacement character U+FFFD.");
}

let data;
try {
  data = JSON.parse(raw);
} catch (err) {
  console.error(`FAIL: Invalid JSON in rules.json: ${err.message}`);
  process.exit(1);
}

if (!data || typeof data !== "object") {
  errors.push("Root JSON value must be an object.");
}

const meta = data?.meta;
if (!meta || typeof meta !== "object") {
  errors.push("Missing meta object.");
} else {
  for (const key of REQUIRED_META_KEYS) {
    if (!(key in meta) || !meta[key]) {
      errors.push(`meta.${key} is missing or empty.`);
    }
  }
}

const urlsChecked = [];
function checkUrl(label, url) {
  urlsChecked.push(url);
  if (!isValidDorUrl(url)) {
    errors.push(`${label} must start with https://dor.wa.gov/ or https://webgis.dor.wa.gov/ (got: ${String(url)})`);
  }
}

if (meta) {
  checkUrl("meta.dor_hub_url", meta.dor_hub_url);
  checkUrl("meta.penalty_relief_url", meta.penalty_relief_url);
  checkUrl("meta.rate_fallback_url", meta.rate_fallback_url);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.last_verified ?? "")) {
    errors.push(`meta.last_verified must be YYYY-MM-DD (got: ${meta.last_verified})`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.effective_date ?? "")) {
    errors.push(`meta.effective_date must be YYYY-MM-DD (got: ${meta.effective_date})`);
  }
}

const categories = Array.isArray(data?.categories) ? data.categories : null;
if (!categories) {
  errors.push("categories must be an array.");
} else {
  const seenCatIds = new Set();
  let totalScenarios = 0;

  for (const cat of categories) {
    if (!cat?.id || typeof cat.id !== "string") {
      errors.push("Category missing string id.");
      continue;
    }
    if (seenCatIds.has(cat.id)) {
      errors.push(`Duplicate category id: ${cat.id}`);
    }
    seenCatIds.add(cat.id);

    for (const field of ["label", "short_desc", "igs_url"]) {
      if (typeof cat[field] !== "string" || cat[field].trim().length === 0) {
        errors.push(`Category ${cat.id} missing non-empty ${field}.`);
      }
    }
    checkUrl(`categories[${cat.id}].igs_url`, cat.igs_url);

    if (!Array.isArray(cat.scenarios) || cat.scenarios.length < 2 || cat.scenarios.length > 4) {
      errors.push(`Category ${cat.id} must have 2-4 scenarios (got ${cat.scenarios?.length ?? 0}).`);
      continue;
    }

    const seenScenarioIds = new Set();
    for (const sc of cat.scenarios) {
      totalScenarios += 1;
      const prefix = `${cat.id}.${sc?.id ?? "<missing>"}`;
      if (!sc?.id || typeof sc.id !== "string") {
        errors.push(`Scenario in ${cat.id} missing string id.`);
        continue;
      }
      if (seenScenarioIds.has(sc.id)) {
        errors.push(`Duplicate scenario id: ${prefix}`);
      }
      seenScenarioIds.add(sc.id);

      for (const key of REQUIRED_SCENARIO_KEYS) {
        if (typeof sc[key] !== "string" || sc[key].trim().length === 0) {
          errors.push(`Scenario ${prefix} missing non-empty ${key}.`);
        }
      }
      if (!ALLOWED_VERDICTS.has(sc.verdict)) {
        errors.push(`Scenario ${prefix} has invalid verdict: ${String(sc.verdict)}`);
      }
      if ("igs_url" in sc && sc.igs_url !== undefined) {
        checkUrl(`${prefix}.igs_url`, sc.igs_url);
      }
    }
  }

  for (const requiredId of REQUIRED_CATEGORIES) {
    if (!seenCatIds.has(requiredId)) {
      errors.push(`Missing required category: ${requiredId}`);
    }
  }
  if (categories.length !== REQUIRED_CATEGORIES.length) {
    errors.push(`Expected ${REQUIRED_CATEGORIES.length} categories, found ${categories.length}.`);
  }

  if (errors.length === 0) {
    console.log(
      `PASS: rules.json valid (${categories.length} categories, ${totalScenarios} scenarios, ${urlsChecked.length} DOR URLs, ${(byteSize / 1024).toFixed(2)} KB)`,
    );
    process.exit(0);
  }
}

console.error(`FAIL: ${errors.length} validation error(s) in rules.json:`);
for (const err of errors) {
  console.error(`  - ${err}`);
}
process.exit(1);
