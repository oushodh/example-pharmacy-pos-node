import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createClient } from "../src/client.ts";

const log = mock.method(console, "error", () => {});

/** Asks for one medicine through the real SDK with a fake fetch, and counts the calls. */
async function callsFor(status: number, code: string, retryAfter: string): Promise<number> {
  let calls = 0;
  const client = createClient(async () => {
    calls++;
    return Response.json({ error: { code, message: code } }, { status, headers: { "retry-after": retryAfter, "x-request-id": "req-1" } });
  })!;
  await assert.rejects(client.getMedicine("01a1ba6f-f4d6-7143-ac84-9376f520eef8"));
  return calls;
}

test("without a key there is no client", () => {
  delete process.env.OUSHODH_API_KEY;
  assert.equal(createClient(), null);
});

test("a 5xx and a short rate_limited are tried again once; a long wait and a used-up quota are not", async () => {
  process.env.OUSHODH_API_KEY = "test-key";
  assert.equal(await callsFor(500, "internal", ""), 2);
  assert.equal(await callsFor(429, "rate_limited", "1"), 2);
  assert.equal(await callsFor(429, "rate_limited", "40"), 1);
  assert.equal(await callsFor(429, "quota_exceeded", "1"), 1);
  assert.equal(await callsFor(429, "daily_search_limit", "1"), 1);
});

test("the log has the status, the code and the request ID, never the key", async () => {
  process.env.OUSHODH_API_KEY = "test-key";
  log.mock.resetCalls();
  await callsFor(404, "not_found", "");
  const line = String(log.mock.calls[0]!.arguments[0]);
  assert.match(line, /404 not_found request req-1/);
  assert.doesNotMatch(line, /test-key/);
});
