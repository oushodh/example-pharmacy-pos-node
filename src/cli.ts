import { checkChanges } from "./check-changes.ts";
import { createClient } from "./client.ts";
import { openDb, seed } from "./db.ts";
import { createApp } from "./server.ts";

const db = openDb(process.env.DB_PATH || "pos.sqlite");
seed(db);
const cmd = process.argv[2];

if (cmd === "serve") {
  const port = Number(process.env.PORT || 3000);
  createApp(db, createClient()).listen(port, () => console.log(`POS example on http://localhost:${port}`));
} else if (cmd === "check-changes") {
  try {
    const skus = await checkChanges(db, createClient());
    if (skus.length === 0) console.log("No stocked medicine has changed since the last check.");
    else console.log(`Review these SKUs (their medicine record changed): ${skus.join(", ")}`);
  } catch (error) {
    console.error(`Check failed: ${error instanceof Error ? error.message : error}. Run it again later.`);
    process.exit(1);
  }
} else {
  console.error("Usage: pnpm start | pnpm check-changes");
  process.exit(2);
}
