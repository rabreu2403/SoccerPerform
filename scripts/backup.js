// Database backup: npm run backup   ("npm run atualizar" runs it on its own).
// Postgres (DATABASE_URL) -> pg_dump into backups/. Embedded dev database (.data) -> folder copy.
// Keeps the most recent BACKUPS_MANTER copies (default 5). backups/ is outside Git.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BACKUP_DIR = path.join(ROOT, "backups");

const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

function prune(keep) {
  if (!fs.existsSync(BACKUP_DIR)) return;
  const all = fs.readdirSync(BACKUP_DIR).filter((f) => f.startsWith("sportperform-")).sort();
  for (const f of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(path.join(BACKUP_DIR, f), { recursive: true, force: true });
}

/** Returns { ok, file?, bytes?, error? }. Never throws. */
export function makeBackup(reason = "manual") {
  const keep = Number(process.env.BACKUPS_MANTER) || 5;
  const tag = String(reason).replace(/[^a-z0-9-]+/gi, "-").slice(0, 40);
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  } catch (e) {
    return { ok: false, error: e.message };
  }
  const url = process.env.DATABASE_URL;
  if (url) {
    const file = path.join(BACKUP_DIR, `sportperform-${stamp()}-${tag}.dump`);
    const r = spawnSync("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", `--file=${file}`, `--dbname=${url}`], {
      encoding: "utf8",
      timeout: 15 * 60 * 1000,
    });
    if (r.error || r.status !== 0) {
      fs.rmSync(file, { force: true });
      const error = r.error ? (r.error.code === "ENOENT" ? "pg_dump não encontrado" : r.error.message) : String(r.stderr || "").trim().split("\n").pop();
      return { ok: false, error };
    }
    prune(keep);
    return { ok: true, file, bytes: fs.statSync(file).size };
  }
  const data = path.join(ROOT, ".data");
  if (!fs.existsSync(data)) return { ok: true, file: null, bytes: 0, note: "sem banco para copiar" };
  const dir = path.join(BACKUP_DIR, `sportperform-${stamp()}-${tag}-embutido`);
  try {
    fs.cpSync(data, dir, { recursive: true });
  } catch (e) {
    return { ok: false, error: e.message };
  }
  prune(keep);
  return { ok: true, file: dir, bytes: 0 };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = makeBackup(process.argv[2] || "manual");
  if (r.ok && r.file) console.log(`Backup salvo em ${path.relative(ROOT, r.file)}${r.bytes ? ` (${(r.bytes / 1048576).toFixed(1)} MB)` : ""}.`);
  else if (r.ok) console.log(`Nada para copiar (${r.note}).`);
  else {
    console.error(`Não foi possível fazer o backup: ${r.error}`);
    process.exit(1);
  }
}
