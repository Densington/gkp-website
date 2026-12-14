# Zefix proxy for client onboarding

The onboarding page (`/onboarding/`) lets company clients search the Swiss commercial register (Zefix) and pick their company, so name, UID, legal form, seat and address come from the register instead of being typed in.

The official Zefix API needs a username and password. They must not sit in the public website, so this small Cloudflare Worker holds them and passes only the search results to the page.

Until the proxy is live, `zefix_proxy_url` in `data/config.json` stays empty and the page simply shows manual company fields (with a Swiss UID check). Nothing breaks.

## 1. Get Zefix API access (free)

Email **zefix@bj.admin.ch** and ask for access to the **Zefix PublicREST API** for Global Key Partners GmbH (UID CHE-290.002.830), purpose: client onboarding / KYC (look-up of Swiss companies by name and UID). You receive a username and password.

There is also a test environment (`https://www.zefixintg.admin.ch/ZefixPublicREST/api/v1`) if they give you test credentials first.

## 2. Deploy the worker (Cloudflare, one-time)

```bash
cd zefix-proxy
npx wrangler login
npx wrangler secret put ZEFIX_USER
npx wrangler secret put ZEFIX_PASS
npx wrangler deploy
```

Wrangler prints the worker's address, e.g. `https://gkp-zefix-proxy.<account>.workers.dev`. Optionally give it a custom route such as `zefix.globalkeypartners.com` in the Cloudflare dashboard.

## 3. Switch it on

Set the address in `data/config.json`:

```json
"zefix_proxy_url": "https://gkp-zefix-proxy.<account>.workers.dev"
```

Push to `main`. The site rebuilds and the register search appears on the onboarding page.

## Endpoints

| Call | Returns |
|---|---|
| `GET /search?q=Muster AG` | up to 8 active companies: name, UID, legal form, seat, status |
| `GET /search?q=CHE-123.456.789` | the company with that UID |
| `GET /company/CHE123456789` | the same plus the registered address, in parts (street, number, postcode, town) |

Only requests from `globalkeypartners.com` are accepted (see `ALLOWED_ORIGINS`). Zefix covers Swiss companies only; foreign companies use the manual fields.
