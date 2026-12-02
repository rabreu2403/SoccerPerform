// Applies server/schema.sql (safe to run many times) and confirms the tables: npm run migrate
// The server also does this on start; "npm run atualizar" runs it before you restart.
import { createDb, EXPECTED_TABLES } from "../server/db";

const url = process.env.DATABASE_URL;
if (!url) console.warn("DATABASE_URL não definido: migrando o banco embutido de desenvolvimento (.data).");
const db = await createDb({ url, dataDir: url ? undefined : ".data" });
const { rows } = await db.query<{ table_name: string }>(
  `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
);
await db.close();
const have = new Set(rows.map((r) => r.table_name));
const missing = EXPECTED_TABLES.filter((t) => !have.has(t));
if (missing.length) {
  console.error(`Faltam tabelas depois da migração: ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`Banco atualizado: ${EXPECTED_TABLES.length} tabelas conferidas.`);
