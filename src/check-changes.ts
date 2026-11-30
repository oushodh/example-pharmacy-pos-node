import type { Api } from "./client.ts";
import type { Db } from "./db.ts";

/**
 * Asks which medicines changed since the last check and keeps only the ones in the items table.
 * Returns the SKUs a person should review. Nothing from the API is stored except the check time.
 * The first run only records a starting time.
 */
export async function checkChanges(db: Db, api: Api): Promise<string[]> {
  const meta = await api.meta();
  const now = meta.last_import ?? new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const row = db.prepare("SELECT checked_at FROM checks WHERE id = 1").get() as { checked_at: string } | undefined;
  const flagged = new Set<string>();

  if (row) {
    const ours = db.prepare("SELECT sku FROM items WHERE oushodh_uuid = ?");
    let cursor: string | undefined;
    do {
      const page = await api.listMedicines({ updatedSince: row.checked_at, limit: 500, cursor });
      for (const m of page.items) {
        const own = ours.get(m.uuid) as { sku: string } | undefined;
        if (own) flagged.add(own.sku);
      }
      cursor = page.next ?? undefined;
    } while (cursor);
  }

  // Saved last, so a failed check is run again from the same time.
  db.prepare("INSERT INTO checks (id, checked_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET checked_at = excluded.checked_at").run(now);
  return [...flagged].sort();
}
