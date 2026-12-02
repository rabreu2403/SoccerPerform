// Database access. Uses Postgres when DATABASE_URL is set (Replit Postgres),
// otherwise an embedded Postgres (PGlite) so the app also runs with zero setup
// and in automated tests.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export interface Db {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA = readFileSync(path.join(here, "schema.sql"), "utf8");

export const EXPECTED_TABLES = [
  "users", "sessions", "players", "grants", "access_log", "hydration", "meals", "notes",
  "chat_messages", "training_sessions", "dexa_scans", "feedback",
];

/**
 * Migrations may only add things. Anything that can delete or rewrite player data is refused,
 * so an update can never wipe data by accident.
 */
export function assertAdditive(sql: string) {
  const code = sql.replace(/--.*$/gm, "").replace(/\bON\s+(DELETE|UPDATE)\b/gi, "");
  const bad = [
    /\bDROP\b/i, /\bDELETE\b/i, /\bTRUNCATE\b/i, /\bUPDATE\b/i,
    /\bALTER\s+COLUMN\b/i, /\bRENAME\b/i, /\bALTER\s+TABLE\s+\w+\s+(?!ADD\b)/i,
  ].find((re) => re.test(code));
  if (bad) throw new Error(`schema.sql has a destructive statement (${bad}). Migrations may only add tables, columns and indexes.`);
}
assertAdditive(SCHEMA);

export async function createDb(opts: { url?: string; dataDir?: string } = {}): Promise<Db> {
  let db: Db;
  if (opts.url) {
    const pg = (await import("pg")).default;
    const pool = new pg.Pool({
      connectionString: opts.url,
      ssl: /sslmode=disable|localhost|127\.0\.0\.1/.test(opts.url) ? undefined : { rejectUnauthorized: false },
    });
    db = {
      query: async (sql, params) => {
        const r = await pool.query(sql, params as any[]);
        return { rows: r.rows };
      },
      exec: async (sql) => {
        await pool.query(sql);
      },
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const lite = new PGlite(opts.dataDir);
    db = {
      query: async (sql, params) => {
        const r = await lite.query(sql, params as any[]);
        return { rows: r.rows as any[] };
      },
      exec: async (sql) => {
        await lite.exec(sql);
      },
      close: () => lite.close(),
    };
  }
  await db.exec(SCHEMA);
  return db;
}
