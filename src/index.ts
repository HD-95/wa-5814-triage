const WA_DOR_API_URL = "https://webgis.dor.wa.gov/webapi/AddressRates.aspx";
const FALLBACK_LOOKUP_URL = "https://webgis.dor.wa.gov/taxratelookup/";
const ZIP_REGEX = /^\d{5}$/;
const MAX_ADDR_LENGTH = 120;
const MAX_CITY_LENGTH = 60;
const UPSTREAM_TIMEOUT_MS = 4000;
const MAX_UPSTREAM_BYTES = 16 * 1024;
const CACHE_TTL_SECONDS = 86400;

type RatePrecision = "exact" | "zip_only" | "invalid" | "other";

interface RateSuccessResponse {
  ok: true;
  code: string;
  loccode: string;
  rate: number | null;
  localrate: number | null;
  staterate: number | null;
  period: string | null;
  jurisdiction: string | null;
  rta: string | null;
  ptba: string | null;
  debughint: string | null;
  precision: RatePrecision;
  fallback_url: string;
  source: "wa_dor_webapi";
}

interface ErrorResponse {
  ok: false;
  error: string;
  message: string;
  reason?: string;
  fallback_url?: string;
}

function jsonResponse(
  body: RateSuccessResponse | ErrorResponse,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function upstreamErrorResponse(reason: string): Response {
  return jsonResponse(
    {
      ok: false,
      error: "upstream_unavailable",
      reason,
      message:
        "WA DOR live tax rate service is temporarily unavailable. Look up the rate directly on the official WA DOR tool.",
      fallback_url: FALLBACK_LOOKUP_URL,
    },
    502,
    { "Cache-Control": "no-store" },
  );
}

function decodeXmlEntities(value: string): string {
  return value.replace(
    /&(amp|lt|gt|quot|apos);/g,
    (_match, entity: string) => {
      switch (entity) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
          return "'";
        default:
          return `&${entity};`;
      }
    },
  );
}

function extractTagAttributes(
  xml: string,
  tagName: string,
): Record<string, string> | null {
  const tagPattern = new RegExp(`<${tagName}\\b([^>]*?)\\s*/?>`, "i");
  const tagMatch = tagPattern.exec(xml);
  if (!tagMatch) {
    return null;
  }

  const rawAttrs = tagMatch[1] ?? "";
  const attrs: Record<string, string> = {};
  const attrPattern = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let attrMatch: RegExpExecArray | null;

  while ((attrMatch = attrPattern.exec(rawAttrs)) !== null) {
    const key = attrMatch[1]?.toLowerCase();
    const rawValue = attrMatch[2] ?? attrMatch[3] ?? "";
    if (key) {
      attrs[key] = decodeXmlEntities(rawValue.trim());
    }
  }

  return attrs;
}

function parseRateNumber(raw: string | undefined): number | null {
  if (!raw || raw === "-1") {
    return null;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  return parsed;
}

function classifyPrecision(code: string): RatePrecision {
  if (code === "0" || code === "1" || code === "2") {
    return "exact";
  }
  if (code === "5") {
    return "zip_only";
  }
  if (code === "9") {
    return "invalid";
  }
  return "other";
}

function parseDorXml(xml: string): RateSuccessResponse | null {
  const responseAttrs = extractTagAttributes(xml, "response");
  if (!responseAttrs) {
    return null;
  }

  const code = responseAttrs["code"];
  const loccode = responseAttrs["loccode"];
  const rawRate = responseAttrs["rate"];
  const rawLocalRate = responseAttrs["localrate"];

  if (
    code === undefined ||
    loccode === undefined ||
    rawRate === undefined ||
    rawLocalRate === undefined
  ) {
    return null;
  }

  const addressAttrs = extractTagAttributes(xml, "addressline");
  const rateAttrs = extractTagAttributes(xml, "rate");

  const period = addressAttrs?.["period"] || null;
  const rta = addressAttrs?.["rta"] || null;
  const ptba = addressAttrs?.["ptba"] || null;
  const jurisdiction = rateAttrs?.["name"] || null;
  const staterate = parseRateNumber(rateAttrs?.["staterate"]);
  const debughint = responseAttrs["debughint"] || null;

  return {
    ok: true,
    code,
    loccode,
    rate: parseRateNumber(rawRate),
    localrate: parseRateNumber(rawLocalRate),
    staterate,
    period,
    jurisdiction,
    rta,
    ptba,
    debughint,
    precision: classifyPrecision(code),
    fallback_url: FALLBACK_LOOKUP_URL,
    source: "wa_dor_webapi",
  };
}

async function readBoundedText(
  response: Response,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      await response.body?.cancel();
      return { ok: false, reason: "upstream_body_too_large" };
    }
  }

  if (!response.body) {
    return { ok: false, reason: "upstream_empty_body" };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, reason: "upstream_body_too_large" };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return {
    ok: true,
    text: new TextDecoder("utf-8").decode(merged),
  };
}

function buildCacheKey(
  origin: string,
  zip: string,
  addr: string,
  city: string,
): Request {
  const keyUrl = new URL("/api/rate", origin);
  keyUrl.searchParams.set("zip", zip);
  if (addr.length > 0) {
    keyUrl.searchParams.set("addr", addr.toLowerCase());
  }
  if (city.length > 0) {
    keyUrl.searchParams.set("city", city.toLowerCase());
  }
  return new Request(keyUrl.toString(), { method: "GET" });
}

export default {
  async fetch(
    request: Request,
    _env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname !== "/api/rate") {
      return jsonResponse(
        {
          ok: false,
          error: "not_found",
          message: "Endpoint not found.",
        },
        404,
        { "Cache-Control": "no-store" },
      );
    }

    if (request.method !== "GET") {
      return jsonResponse(
        {
          ok: false,
          error: "method_not_allowed",
          message: "Only GET requests are supported.",
        },
        405,
        { Allow: "GET", "Cache-Control": "no-store" },
      );
    }

    const zip = (url.searchParams.get("zip") ?? "").trim();
    const addr = (url.searchParams.get("addr") ?? "").trim();
    const city = (url.searchParams.get("city") ?? "").trim();

    if (!ZIP_REGEX.test(zip)) {
      return jsonResponse(
        {
          ok: false,
          error: "invalid_zip",
          message: "Parameter 'zip' must be a 5-digit WA ZIP code.",
        },
        400,
        { "Cache-Control": "no-store" },
      );
    }

    if (addr.length > MAX_ADDR_LENGTH) {
      return jsonResponse(
        {
          ok: false,
          error: "invalid_addr",
          message: `Parameter 'addr' must be ${MAX_ADDR_LENGTH} characters or fewer.`,
        },
        400,
        { "Cache-Control": "no-store" },
      );
    }

    if (city.length > MAX_CITY_LENGTH) {
      return jsonResponse(
        {
          ok: false,
          error: "invalid_city",
          message: `Parameter 'city' must be ${MAX_CITY_LENGTH} characters or fewer.`,
        },
        400,
        { "Cache-Control": "no-store" },
      );
    }

    const cache = caches.default;
    const cacheKey = buildCacheKey(url.origin, zip, addr, city);
    const cached = await cache.match(cacheKey);
    if (cached) {
      console.log(
        JSON.stringify({
          event: "rate_lookup",
          cache: "hit",
          zip,
          has_addr: addr.length > 0,
        }),
      );
      const hitHeaders = new Headers(cached.headers);
      hitHeaders.set("X-Cache", "HIT");
      return new Response(cached.body, {
        status: cached.status,
        headers: hitHeaders,
      });
    }

    const upstreamUrl = new URL(WA_DOR_API_URL);
    upstreamUrl.searchParams.set("output", "xml");
    upstreamUrl.searchParams.set("addr", addr);
    upstreamUrl.searchParams.set("city", city);
    upstreamUrl.searchParams.set("zip", zip);

    let upstreamResponse: Response;
    try {
      upstreamResponse = await fetch(upstreamUrl.toString(), {
        method: "GET",
        headers: { Accept: "application/xml, text/xml;q=0.9" },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch (error) {
      const reason =
        error instanceof DOMException && error.name === "TimeoutError"
          ? "upstream_timeout"
          : "upstream_fetch_failed";
      console.error(
        JSON.stringify({
          event: "rate_lookup_error",
          reason,
          zip,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return upstreamErrorResponse(reason);
    }

    if (!upstreamResponse.ok) {
      const status = upstreamResponse.status;
      await upstreamResponse.body?.cancel();
      console.error(
        JSON.stringify({
          event: "rate_lookup_error",
          reason: "upstream_non_200",
          upstream_status: status,
          zip,
        }),
      );
      return upstreamErrorResponse("upstream_non_200");
    }

    const bodyResult = await readBoundedText(
      upstreamResponse,
      MAX_UPSTREAM_BYTES,
    );
    if (!bodyResult.ok) {
      console.error(
        JSON.stringify({
          event: "rate_lookup_error",
          reason: bodyResult.reason,
          zip,
        }),
      );
      return upstreamErrorResponse(bodyResult.reason);
    }

    const parsed = parseDorXml(bodyResult.text);
    if (!parsed) {
      console.error(
        JSON.stringify({
          event: "rate_lookup_error",
          reason: "upstream_xml_parse_failed",
          zip,
          body_bytes: bodyResult.text.length,
        }),
      );
      return upstreamErrorResponse("upstream_xml_parse_failed");
    }

    console.log(
      JSON.stringify({
        event: "rate_lookup",
        cache: "miss",
        zip,
        has_addr: addr.length > 0,
        code: parsed.code,
        loccode: parsed.loccode,
        precision: parsed.precision,
      }),
    );

    const response = jsonResponse(parsed, 200, {
      "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
      "X-Cache": "MISS",
    });

    ctx.waitUntil(cache.put(cacheKey, response.clone()));

    return response;
  },
} satisfies ExportedHandler<Env>;
