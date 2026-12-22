# Oushodh example: pharmacy POS backend (Node.js)

A small HTTP JSON server with SQLite that shows how a point-of-sale backend can use the Oushodh API. Your own table
holds your SKU, price and stock, and the medicine `uuid` it maps to. Medicine details are read from the API when a
screen opens. It is an example, not production software.

## Rules it shows

- **The key stays on the server.** Read from `OUSHODH_API_KEY`. The counter screen talks to this server, never to the
  API.
- **Store IDs, not API answers.** `items` keeps `oushodh_uuid` beside your own data. Search rows and medicine details
  are answered and forgotten. A sale line is yours, so it keeps the name and price as they were on that day.
- **Read details live.** `GET /items/:sku` calls Get a medicine by `uuid` each time.
- **No bulk collection.** Only `check-changes` uses `updated_since`, and it keeps only the uuids already in `items`.
- **Errors.** If the API fails or times out, `/items/:sku` returns your own record with `live: false` and logs the
  error. A sale never calls the API, so it is never stopped. The SDK retries `429 rate_limited` (waiting for
  `Retry-After`), `5xx` and network errors itself. A used-up daily or monthly limit is not retried.

## Setup

Node 22.18 or newer and pnpm. It uses `node:sqlite` (Node 22 prints an experimental warning; Node 24 does not).

```sh
pnpm install
cp .env.example .env     # then put your key after OUSHODH_API_KEY=
```

| Variable | Meaning |
|---|---|
| `OUSHODH_API_KEY` | Your API key (starts with `oush_`). Required. |
| `OUSHODH_BASE_URL` | Optional. Defaults to `https://api.oushodh.dev`. |
| `PORT` | Optional. Default `3000`. |
| `DB_PATH` | Optional. Default `pos.sqlite` in this folder. |

To use a test key, put it in `.env` (git ignores that file) and set `OUSHODH_BASE_URL` if the test API has its own
address.

## Run

```sh
pnpm start
```

The first start creates the database and adds five sample items (own names and prices, with uuids from the migration
example's expected output) and one unmapped item (SKU 9001).

| Route | What it does |
|---|---|
| `GET /search?q=napa` | Searches the API (2 letters or more, limit 10). Each row says if it is stocked and gives your SKU. |
| `GET /items/1001` | Your record, plus live details when the item is mapped. `live: false` if the API failed. |
| `POST /sales` | Body `{"lines":[{"sku":"1001","qty":2}]}`. Writes the sale and lowers stock. |

```sh
curl "localhost:3000/search?q=napa"
curl localhost:3000/items/1001
curl -X POST localhost:3000/sales -d '{"lines":[{"sku":"1001","qty":2}]}'
```

### Check for changes

```sh
pnpm check-changes
```

It calls `meta()`, then asks for medicines changed since the last check, keeps only the uuids in `items`, and prints
the SKUs a person should review. It stores nothing from the answers except the check time (table `checks`). The
first run only records a starting time. A SKU can be listed again on the next run if its medicine changed at the same
second as the saved time.

The API gives 10 medicines a page, and each page is one request. A free or test key can read 20 such pages a day after
the first. If more changed, the check stops with an error and does not save the time.

## Test and check

```sh
pnpm test        # no network: a fake client stands in for the SDK
pnpm typecheck
```

## Links

- Integration guide: https://oushodh.dev/docs/integration
- This example: https://oushodh.dev/docs/integration/pharmacy
- Terms of use: https://oushodh.dev/terms-of-use

Not medical advice: the data describes medicines.
