// GKP Zefix proxy: Cloudflare Worker
//
// Lets the client onboarding page search the Swiss commercial register (Zefix)
// without exposing GKP's Zefix API credentials in the browser.
//
//   GET /search?q=<name or UID>   -> [{ name, uid, legalForm, seat, status, ehraid }]
//   GET /company/<CHE123456789>   -> { name, uid, legalForm, seat, status, ehraid,
//                                     address: { street, houseNumber, postcode, town, country, careOf, addon, poBox } }
//
// Secrets (wrangler secret put):  ZEFIX_USER, ZEFIX_PASS
// Vars (wrangler.toml):           ZEFIX_BASE, ALLOWED_ORIGINS

const DEFAULT_BASE = "https://www.zefix.admin.ch/ZefixPublicREST/api/v1";

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "https://globalkeypartners.com,https://www.globalkeypartners.com")
      .split(",").map((s) => s.trim()).filter(Boolean);
    const cors = {
      "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, cors);
    if (origin && !allowed.includes(origin)) return json({ error: "Origin not allowed" }, 403, cors);

    const url = new URL(request.url);
    const base = (env.ZEFIX_BASE || DEFAULT_BASE).replace(/\/+$/, "");
    const auth = "Basic " + btoa(`${env.ZEFIX_USER}:${env.ZEFIX_PASS}`);
    const headers = { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" };

    try {
      if (url.pathname === "/search") {
        const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
        if (q.length < 2) return json([], 200, cors);
        const uid = uidDigits(q);
        if (uid) {
          const r = await fetch(`${base}/company/uid/CHE${uid}`, { headers });
          if (r.status === 404) return json([], 200, cors);
          if (!r.ok) return json({ error: "Register unavailable" }, 502, cors);
          return json(asArray(await r.json()).map(short), 200, cors, 300);
        }
        const r = await fetch(`${base}/company/search`, {
          method: "POST", headers,
          body: JSON.stringify({ name: q, activeOnly: true }),
        });
        if (r.status === 404) return json([], 200, cors);
        if (!r.ok) return json({ error: "Register unavailable" }, 502, cors);
        return json(asArray(await r.json()).slice(0, 8).map(short), 200, cors, 300);
      }

      const m = url.pathname.match(/^\/company\/([^/]+)$/);
      if (m) {
        const uid = uidDigits(decodeURIComponent(m[1]));
        if (!uid) return json({ error: "Invalid UID" }, 400, cors);
        const r = await fetch(`${base}/company/uid/CHE${uid}`, { headers });
        if (r.status === 404) return json({ error: "Not found" }, 404, cors);
        if (!r.ok) return json({ error: "Register unavailable" }, 502, cors);
        const c = asArray(await r.json())[0];
        if (!c) return json({ error: "Not found" }, 404, cors);
        return json({ ...short(c), address: address(c.address) }, 200, cors, 3600);
      }

      return json({ error: "Not found" }, 404, cors);
    } catch (e) {
      return json({ error: "Register unavailable" }, 502, cors);
    }
  },
};

function uidDigits(v) {
  const m = String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, "").match(/^CHE(\d{9})$/);
  return m ? m[1] : null;
}

function asArray(x) { return Array.isArray(x) ? x : x ? [x] : []; }

function label(v) {
  if (!v) return "";
  if (typeof v === "string") return v;
  return v.en || v.de || v.fr || v.it || "";
}

function short(c) {
  return {
    name: c.name || "",
    uid: c.uid || "",
    legalForm: label(c.legalForm && (c.legalForm.name || c.legalForm.shortName)),
    seat: c.legalSeat || "",
    status: c.status || "",
    ehraid: c.ehraid || "",
  };
}

function address(a) {
  if (!a) return null;
  return {
    careOf: a.careOf || "",
    street: a.street || "",
    houseNumber: a.houseNumber || "",
    addon: a.addon || "",
    poBox: a.poBox || "",
    postcode: a.swissZipCode ? String(a.swissZipCode) : "",
    town: a.city || a.town || "",
    country: "Switzerland",
  };
}

function json(body, status, cors, maxAge) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": maxAge ? `public, max-age=${maxAge}` : "no-store",
    },
  });
}
