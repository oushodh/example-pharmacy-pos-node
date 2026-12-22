import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Api } from "../src/client.ts";
import { checkChanges } from "../src/check-changes.ts";
import { openDb, seed } from "../src/db.ts";
import { createApp } from "../src/server.ts";

const NAPA = "01a1ba6f-f4d6-7143-ac84-9376f520eef8";
const OTHER = "00000000-0000-0000-0000-000000000000";
const detail = { uuid: NAPA, id: "PH-1", product_name: "Napa 500 mg Tablet", generic_name: "Paracetamol", strength: "500 mg", dosage_form: "Tablet", manufacturer: { id: 1, name: "Beximco" }, prices: { currency: "BDT" } };

let failing = false;
const fake = {
  async search() {
    if (failing) throw new Error("down");
    return { items: [detail, { ...detail, uuid: OTHER, id: "PH-2" }], total: 2 };
  },
  async getMedicine() {
    if (failing) throw new Error("down");
    return detail;
  },
  async meta() {
    return { client: "x", id_profile: "Pharmacy", medicines: 1, last_import: "2026-11-30T00:00:00Z" };
  },
  // Two short pages: only `next` says where the list ends.
  async listMedicines(p: { limit?: number; cursor?: string }) {
    assert.equal(p.limit, 10);
    return p.cursor ? { items: [{ uuid: NAPA }], next: null, total: 2 } : { items: [{ uuid: OTHER }], next: "p2", total: 2 };
  },
} as unknown as Api;

const db = openDb(":memory:");
seed(db);
const server = createApp(db, fake, () => {});
let base = "";
before(() => new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => ((base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`), ok()))));
after(() => server.close());

test("search marks stocked rows with their SKU and rejects short queries", async () => {
  const body = (await (await fetch(`${base}/search?q=napa`)).json()) as { items: { stocked: boolean; sku: string | null; manufacturer: string }[] };
  assert.equal(body.items[0]!.manufacturer, "Beximco");
  assert.deepEqual(body.items.map((i) => [i.stocked, i.sku]), [[true, "1001"], [false, null]]);
  assert.equal((await fetch(`${base}/search?q=n`)).status, 400);
});

test("item shows live details, and falls back to our record on an API error", async () => {
  const ok = (await (await fetch(`${base}/items/1001`)).json()) as { live: boolean; details: { generic_name: string; manufacturer: string } };
  assert.equal(ok.live, true);
  assert.equal(ok.details.generic_name, "Paracetamol");
  assert.equal(ok.details.manufacturer, "Beximco");

  failing = true;
  const res = await fetch(`${base}/items/1001`);
  const down = (await res.json()) as { live: boolean; item: { name: string } };
  failing = false;
  assert.equal(res.status, 200);
  assert.deepEqual([down.live, down.item.name], [false, "Napa 500 mg tab"]);
});

test("a sale keeps the name and price of the day, lowers stock, and works while the API is down", async () => {
  failing = true;
  const res = await fetch(`${base}/sales`, { method: "POST", body: JSON.stringify({ lines: [{ sku: "1001", qty: 10 }, { sku: "9001", qty: 1 }] }) });
  failing = false;
  assert.equal(res.status, 201);
  assert.equal(((await res.json()) as { total: number }).total, 17);

  db.prepare("UPDATE items SET price = 2 WHERE sku = '1001'").run();
  const line = db.prepare("SELECT name_as_sold, price_charged, oushodh_uuid FROM sale_lines WHERE sku = '1001'").get();
  assert.deepEqual({ ...line }, { name_as_sold: "Napa 500 mg tab", price_charged: 1.2, oushodh_uuid: NAPA });
  assert.equal((db.prepare("SELECT stock FROM items WHERE sku = '1001'").get() as { stock: number }).stock, 190);

  const tooMany = await fetch(`${base}/sales`, { method: "POST", body: JSON.stringify({ lines: [{ sku: "1001", qty: 9999 }] }) });
  assert.equal(tooMany.status, 409);
});

test("check-changes records a start time first, then flags only our SKUs", async () => {
  assert.deepEqual(await checkChanges(db, fake), []);
  assert.deepEqual(await checkChanges(db, fake), ["1001"]);
  const row = db.prepare("SELECT checked_at FROM checks").get() as { checked_at: string };
  assert.equal(row.checked_at, "2026-11-30T00:00:00Z");
});
