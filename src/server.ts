import { createServer, type Server, type ServerResponse } from "node:http";
import type { Api } from "./client.ts";
import type { Db, Item } from "./db.ts";
import { FILES, readBody, sameSite, send as sendFile, sendJson as send } from "./http.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** api is null when there is no key. */
export function createApp(db: Db, api: Api | null, log: (line: string) => void = console.error): Server {
  const bySku = db.prepare("SELECT * FROM items WHERE sku = ?");
  const byUuid = db.prepare("SELECT sku FROM items WHERE oushodh_uuid = ?");

  async function search(q: string, res: ServerResponse) {
    if (q.length < 3 || q.length > 100) return send(res, 400, { error: "Type 3 to 100 letters." });
    if (!api) return send(res, 503, { error: "Search needs an API key. Set OUSHODH_API_KEY in .env, then start again." });
    try {
      const { items } = await api.search(q, { limit: 10 });
      // Rows are answered, not stored. Only "stocked" and the SKU come from our own table.
      return send(res, 200, {
        items: items.map((m) => {
          const own = byUuid.get(m.uuid) as { sku: string } | undefined;
          return {
            uuid: m.uuid,
            id: m.id,
            product_name: m.product_name,
            generic_name: m.generic_name,
            strength: m.strength,
            dosage_form: m.dosage_form,
            manufacturer: m.manufacturer?.name ?? null,
            stocked: own !== undefined,
            sku: own?.sku ?? null,
          };
        }),
      });
    } catch (error) {
      log(`search failed: ${error}`);
      return send(res, 502, { error: "Search is not available right now. Pick the item from your stock." });
    }
  }

  async function item(sku: string, res: ServerResponse) {
    const row = bySku.get(sku) as Item | undefined;
    if (!row) return send(res, 404, { error: "No such SKU" });
    if (!row.oushodh_uuid || !api) return send(res, 200, { item: row, live: false, details: null });

    try {
      const m = await api.getMedicine(row.oushodh_uuid);
      // Two records were merged: the old uuid still works, but the returned one is the one to keep.
      if (m.uuid !== row.oushodh_uuid) {
        db.prepare("UPDATE items SET oushodh_uuid = ? WHERE sku = ?").run(m.uuid, sku);
        row.oushodh_uuid = m.uuid;
      }
      return send(res, 200, {
        item: row,
        live: true,
        details: {
          product_name: m.product_name,
          generic_name: m.generic_name,
          strength: m.strength,
          dosage_form: m.dosage_form,
          manufacturer: m.manufacturer?.name ?? null,
          prices: m.prices,
        },
      });
    } catch (error) {
      // Fall back to our own record. A screen never blocks the counter.
      log(`details for ${sku} unavailable: ${error}`);
      return send(res, 200, { item: row, live: false, details: null });
    }
  }

  function addItem(body: unknown, res: ServerResponse) {
    const b = (body ?? {}) as Record<string, unknown>;
    const { sku, name, price, stock, oushodh_uuid = null } = b;
    if (typeof sku !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(sku)) {
      return send(res, 400, { error: "The SKU needs 1 to 40 letters, numbers, dots, dashes or underscores. Start with a letter or a number." });
    }
    if (typeof name !== "string" || !name.trim() || name.length > 120) return send(res, 400, { error: "Write a name of 1 to 120 characters." });
    if (typeof price !== "number" || !(price >= 0 && price < 1e7)) return send(res, 400, { error: "Write a price such as 12 or 12.50." });
    if (!Number.isInteger(stock) || (stock as number) < 0) return send(res, 400, { error: "Stock is a whole number, 0 or more." });
    if (oushodh_uuid !== null && (typeof oushodh_uuid !== "string" || !UUID.test(oushodh_uuid))) {
      return send(res, 400, { error: "Pick a medicine from the list." });
    }

    const { changes } = db
      .prepare("INSERT INTO items (sku, name, price, stock, oushodh_uuid) VALUES (?, ?, ?, ?, ?) ON CONFLICT (sku) DO NOTHING")
      .run(sku, name.trim(), price, stock as number, oushodh_uuid);
    return changes === 1 ? send(res, 201, { item: bySku.get(sku) }) : send(res, 409, { error: "Another item has this SKU." });
  }

  function sale(body: unknown, res: ServerResponse) {
    const lines = (body as { lines?: { sku?: unknown; qty?: unknown }[] } | null)?.lines;
    if (!Array.isArray(lines) || lines.length === 0) return send(res, 400, { error: "lines is required" });

    const wanted = new Map<string, number>();
    for (const l of lines) {
      if (typeof l.sku !== "string" || !Number.isInteger(l.qty) || (l.qty as number) < 1) {
        return send(res, 400, { error: "each line needs a sku and a whole qty of 1 or more" });
      }
      wanted.set(l.sku, (wanted.get(l.sku) ?? 0) + (l.qty as number));
    }

    db.exec("BEGIN");
    try {
      const soldAt = new Date().toISOString();
      const { lastInsertRowid } = db.prepare("INSERT INTO sales (sold_at) VALUES (?)").run(soldAt);
      const saleId = Number(lastInsertRowid);
      let total = 0;
      const out = [];

      for (const [sku, qty] of wanted) {
        const row = bySku.get(sku) as Item | undefined;
        if (!row) throw Object.assign(new Error(`No such SKU ${sku}`), { status: 404 });
        if (row.stock < qty) throw Object.assign(new Error(`Not enough stock for ${sku}`), { status: 409 });

        // The name and price are kept as they were on the day of the sale.
        db.prepare("INSERT INTO sale_lines (sale_id, sku, oushodh_uuid, name_as_sold, price_charged, qty) VALUES (?, ?, ?, ?, ?, ?)").run(
          saleId, sku, row.oushodh_uuid, row.name, row.price, qty,
        );
        db.prepare("UPDATE items SET stock = stock - ? WHERE sku = ?").run(qty, sku);
        total += row.price * qty;
        out.push({ sku, name_as_sold: row.name, price_charged: row.price, qty });
      }

      db.exec("COMMIT");
      return send(res, 201, { id: saleId, sold_at: soldAt, lines: out, total: Math.round(total * 100) / 100 });
    } catch (error) {
      db.exec("ROLLBACK");
      return send(res, (error as { status?: number }).status ?? 500, { error: (error as Error).message });
    }
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "GET") {
        const file = FILES[url.pathname];
        if (file) return sendFile(res, 200, file.type, file.body);
        if (url.pathname === "/search") return await search((url.searchParams.get("q") ?? "").trim(), res);
        if (url.pathname === "/items") return send(res, 200, { items: db.prepare("SELECT * FROM items ORDER BY name").all(), has_key: api !== null });
        const m = /^\/items\/([^/]+)$/.exec(url.pathname);
        if (m) return await item(decodeURIComponent(m[1]!), res);
      }

      if (req.method === "POST" && (url.pathname === "/items" || url.pathname === "/sales")) {
        if (!sameSite(req)) return send(res, 403, { error: "This request came from another site." });
        const body: unknown = JSON.parse((await readBody(req)) || "null");
        return url.pathname === "/items" ? addItem(body, res) : sale(body, res);
      }

      return send(res, 404, { error: "Not found" });
    } catch (error) {
      log(`request failed: ${error}`);
      return send(res, 400, { error: "This request could not be read." });
    }
  });
}
