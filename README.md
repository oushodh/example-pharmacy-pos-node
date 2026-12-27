# Oushodh starter: pharmacy counter (Node.js)

A small point of sale on Node.js, without a framework: a counter page and JSON routes that keep your stock and sales, and
read the medicine details from the Oushodh API when an item is opened.

## Start in 3 steps

You need Node 22.18 or newer and pnpm. Node 22 prints a warning about its built-in SQLite; Node 24 does not.

1. Get the code. This also installs the packages and makes your `.env` file.

   ```sh
   git clone https://github.com/oushodh/example-pharmacy-pos-node.git
   cd example-pharmacy-pos-node
   pnpm bootstrap
   ```

2. Get a free key at https://app.oushodh.dev/keys and put it in `.env`, after `OUSHODH_API_KEY=`.

3. Start the counter, then open http://localhost:3000.

   ```sh
   pnpm start
   ```

The first start adds five medicines and a shop bag. Without a key the counter still sells, and the page says what to do.

## What you get

| Route | What it does |
|---|---|
| `GET /` | The counter page: find a medicine, add it to a sale, finish the sale. |
| `GET /search?q=napa` | Search: 3 letters or more, 10 rows at most. Each row says if you stock it, with your SKU. |
| `GET /items` | Your stock, from your own table. |
| `GET /items/1001` | Your item, plus the medicine details, read again each time. `live: false` when they are missing. |
| `POST /items` | Adds an item: `{"sku":"2001","name":"Napa box","price":12,"stock":5,"oushodh_uuid":"..."}`. |
| `POST /sales` | Saves a sale and lowers the stock: `{"lines":[{"sku":"1001","qty":2}]}`. |

```sh
curl "localhost:3000/search?q=napa"
curl localhost:3000/items/1001
curl -X POST localhost:3000/sales -d '{"lines":[{"sku":"1001","qty":2}]}'
```

`pnpm check-changes` lists the SKUs whose medicine record changed since the last check, so a person can review them. The
first run only saves a starting time. It asks for the changed medicines only (`updated_since`), 10 a page, and each page is
one request. A free or test key can read 20 such pages a day after the first. If more changed, the check stops with an
error and does not save the time. A SKU can be listed again if its medicine changed in the same second as the saved time.

## How it works

- **The SDK makes the calls.** The app uses `@oushodh/sdk` (https://oushodh.dev/docs/sdks), with one client in
  `src/client.ts`.
- **The key stays on the server.** The SDK reads `OUSHODH_API_KEY`. The browser talks to this server only.
- **IDs are saved, answers are not.** The `items` table holds `oushodh_uuid` beside your own data. When two records were
  merged, the API answers with another `uuid`, and the app saves that one. A sale line is your own record, so it keeps your
  name and price of that day.
- **Details are read live.** A field that is `null` is left out. Each MRP has its source beside it.
- **Errors.** A sale never calls the API, so it is never stopped. When the API cannot answer, an opened item shows
  your own fields. The log has the status, the error code and the
  `X-Request-Id`.
- **A page does not wait long.** The SDK tries again after a `5xx`, a network error or a `429 rate_limited`, and waits the
  whole `Retry-After`, which can be a minute. A person is waiting at the counter, so this app sets `timeout: 8_000` and
  `maxRetries: 1`, and gives up at once when `Retry-After` is more than 5 seconds. A used-up month or day is never tried
  again. `pnpm check-changes` is a job that nobody waits for, so it does wait.
- **Nothing becomes HTML.** The page writes every value with `textContent`, and a request that another site sends is
  refused.

## Where to change things

| I want to… | File |
|---|---|
| Change the timeout, the retries or the log | `src/client.ts` |
| Add a route, or change what one answers | `src/server.ts` |
| Add a column, or use another database | `src/db.ts` |
| Change the check for changed medicines | `src/check-changes.ts` |
| Change the counter page | `public/counter.html`, `public/counter.js` |
| Change the search box | `public/medicine-search.js` |
| Change the colours and the layout | `public/style.css` |

## Tests

```sh
pnpm test        # no network and no key: a fake stands in for the API
pnpm typecheck
```

## Put it online

Set these variables on the server:

| Variable | Meaning |
|---|---|
| `OUSHODH_API_KEY` | Required. Use the key of a production app for live traffic. |
| `DB_PATH` | The SQLite file, on a disk that is kept when the app restarts. Default `pos.sqlite` in this folder. |
| `PORT` | Optional. Default `3000`. |
| `OUSHODH_BASE_URL` | Optional. Defaults to `https://api.oushodh.dev`. |

Then run:

```sh
pnpm install --frozen-lockfile --prod
pnpm start
```

Three things to do first:

- This starter has no sign-in. Put your own in front of the whole app, or anyone can add an item or a sale.
- `/search` spends your requests. Limit how often one visitor can call it.
- Serve it over HTTPS, through a proxy that passes the `Host` header on: the check on `POST` compares it with `Origin`.

## Limits

- How many requests a plan has: https://oushodh.dev/docs/rate-limits
- What you may store: https://oushodh.dev/docs/what-you-may-store

## Links

- This example: https://oushodh.dev/docs/integration/pharmacy
- Integration guide: https://oushodh.dev/docs/integration
- The SDK: https://oushodh.dev/docs/sdks
- Error codes: https://oushodh.dev/docs/errors
- Terms of use: https://oushodh.dev/terms-of-use

Not medical advice: the data describes medicines.
