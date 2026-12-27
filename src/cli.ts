import { checkChanges } from "./check-changes.ts";
import { createClient, createJobClient } from "./client.ts";
import { openDb, seed } from "./db.ts";
import { createApp } from "./server.ts";

const db = openDb(process.env.DB_PATH || "pos.sqlite");
seed(db);
const cmd = process.argv[2];
const api = cmd === "check-changes" ? createJobClient() : createClient();
if (!api) console.error("Set OUSHODH_API_KEY in .env, then start again. Get a free key: https://app.oushodh.dev/keys");

if (cmd === "serve") {
  const port = Number(process.env.PORT || 3000);
  createApp(db, api).listen(port, () => console.log(`Counter on http://localhost:${port}`));
} else if (cmd === "check-changes") {
  if (!api) process.exit(1);
  try {
    const skus = await checkChanges(db, api);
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
