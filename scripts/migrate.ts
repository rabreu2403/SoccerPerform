// Applies server/schema.sql to the database (safe to run many times).
// The server also does this on start; this script lets you do it before restarting.
import { createDb } from "../server/db";

const url = process.env.DATABASE_URL;
if (!url) console.warn("DATABASE_URL not set: migrating the embedded development database in ./.data");
const db = await createDb({ url, dataDir: url ? undefined : ".data" });
await db.close();
console.log("Database schema is up to date.");
