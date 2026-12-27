# Rules for AI tools

A Node.js starter pharmacy counter for the Oushodh medicine API: TypeScript run directly, no framework. Read `README.md` first.

- Call the API with the official SDK, `@oushodh/sdk` (https://oushodh.dev/docs/sdks), through `src/client.ts`. No own client.
- `OUSHODH_API_KEY` stays on the server. Never send it to the browser, never log it.
- The browser calls this server only.
- Save `oushodh_uuid` and our own data. Never store or cache anything else from an answer.
- If an answer has another `uuid` than the one asked for, save the returned one.
- Leave out a `null`. Never show it as 0 or "N/A".
- Never show, compute or suggest a dose.
- An API price is an "MRP", with its source beside it.
- The counter must sell when the API is down: a sale never calls it. Keep the timeout and the retry rules in `src/client.ts`.
- Search: from 3 letters, 250 ms after the last one, 10 rows at most. Never page through the whole list: no `medicines()` or `manufacturers()`. `check-changes` always sends `updatedSince`.
- The page writes values with `textContent`, never `innerHTML`.
- Write "manufacturer". Fields are listed at https://oushodh.dev/docs/get-a-medicine: do not invent one.

Commands: `pnpm bootstrap`, `pnpm start`, `pnpm check-changes`, `pnpm test` (no network), `pnpm typecheck`.
