import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Api } from "./client.ts";
import type { Db } from "./db.ts";

interface Item {
  sku: string;
  name: string;
  price: number;
  stock: number;
  oushodh_uuid: string | null;
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

async function readJson(req: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || "null");
}

export function createApp(db: Db, api: Api, log: (line: string) => void = console.error): Server {
  const bySku = db.prepare("SELECT * FROM items WHERE sku = ?");
  const byUuid = db.prepare("SELECT sku FROM items WHERE oushodh_uuid = ?");

  async function search(q: string, res: ServerResponse) {
    if (q.trim().length < 2) return send(res, 400, { error: "q needs at least 2 characters" });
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
      return send(res, 502, { error: "Medicine search is unavailable. Look the item up by SKU." });
    }
  }

  async function item(sku: string, res: ServerResponse) {
    const row = bySku.get(sku) as Item | undefined;
    if (!row) return send(res, 404, { error: "No such SKU" });
    if (!row.oushodh_uuid) return send(res, 200, { item: row, live: false, details: null });

    try {
      const m = await api.getMedicine(row.oushodh_uuid);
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
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      if (req.method === "GET" && url.pathname === "/search") return await search(url.searchParams.get("q") ?? "", res);
      const m = /^\/items\/([^/]+)$/.exec(url.pathname);
      if (req.method === "GET" && m) return await item(decodeURIComponent(m[1]!), res);
      if (req.method === "POST" && url.pathname === "/sales") return sale(await readJson(req), res);
      return send(res, 404, { error: "Not found" });
    } catch (error) {
      log(`request failed: ${error}`);
      return send(res, error instanceof SyntaxError ? 400 : 500, { error: "Bad request" });
    }
  });
}
