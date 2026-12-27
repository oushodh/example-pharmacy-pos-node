import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

export interface Item {
  sku: string;
  name: string;
  price: number;
  stock: number;
  oushodh_uuid: string | null;
}

export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS items (
      sku TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      oushodh_uuid TEXT
    );
    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sold_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sale_lines (
      sale_id INTEGER NOT NULL REFERENCES sales(id),
      sku TEXT NOT NULL,
      oushodh_uuid TEXT,
      name_as_sold TEXT NOT NULL,
      price_charged REAL NOT NULL,
      qty INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS checks (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      checked_at TEXT NOT NULL
    );
  `);
  return db;
}

// SKU 9001 is not a medicine, so it has no uuid.
const SEED: [string, string, number, number, string | null][] = [
  ["1001", "Napa 500 mg tab", 1.2, 200, "01a1ba6f-f4d6-7143-ac84-9376f520eef8"],
  ["1007", "Seclo 20 mg cap", 7, 60, "01a1ba6f-f71d-74e9-9b5d-7078fe508a55"],
  ["1008", "Ace 500 mg tab", 1, 150, "01a1ba6f-f258-7524-8967-572db5b736fc"],
  ["1011", "Maxpro 20 mg tab", 7, 40, "01a1ba6f-f482-76e9-9ee6-8d884e8d77a5"],
  ["1015", "Rivotril 0.5 mg tab", 10, 30, "01a1ba6f-f6df-742e-9902-157541188bf0"],
  ["9001", "Shop bag", 5, 500, null],
];

export function seed(db: Db): void {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM items").get() as { n: number };
  if (n > 0) return;
  const insert = db.prepare("INSERT INTO items (sku, name, price, stock, oushodh_uuid) VALUES (?, ?, ?, ?, ?)");
  for (const row of SEED) insert.run(...row);
}
