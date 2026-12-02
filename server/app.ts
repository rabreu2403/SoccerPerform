import { execSync } from "node:child_process";
import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import multer from "multer";
import { z } from "zod";
import type { Db } from "./db";
import type { AiService, SessionExtract } from "./ai";
import {
  USER_COLUMNS, checkPassword, createSession, hashPassword, loadUser, requirePlayer, requireUser,
  setSessionCookie, SESSION_COOKIE, type User,
} from "./auth";
import { canSeeAnything, logAccess, sharedPlayers, viewerLevels } from "./access";
import { CATEGORIES, ROLES } from "../shared/sharing";
import { acuteChronic, computeTrends, metricValue, type SessionRow } from "../shared/metrics";
import { sessionsToCsv } from "../shared/sessionCsv";
import type { Levels } from "./access";
import { parseWater } from "../shared/waterParser";
import { cleanItem, isValidItem, totals, type FoodItem } from "../shared/nutrition";
import { tagNote } from "../shared/noteTags";

export const APP_VERSION = "0.2.0";
/** Git commit the server started from, so "npm run verificar" can tell an old process from a new one. */
export const COMMIT = (() => {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return process.env.REPL_DEPLOYMENT_COMMIT ?? "desconhecido";
  }
})();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });

type Handler = (req: Request, res: Response) => Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

const LANGS = ["pt", "en", "es"] as const;
const DATE_FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] as const;

const RegisterBody = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().min(1).max(120),
  role: z.enum(["player", ...ROLES]),
  language: z.enum(LANGS).default("pt"),
  units: z.enum(["metric", "imperial"]).default("metric"),
  date_format: z.enum(DATE_FORMATS).default("DD/MM/YYYY"),
});
const PrefsBody = z.object({
  name: z.string().min(1).max(120).optional(),
  language: z.enum(LANGS).optional(),
  units: z.enum(["metric", "imperial"]).optional(),
  date_format: z.enum(DATE_FORMATS).optional(),
  portion_mode: z.enum(["grams", "size"]).optional(),
});
const num = (max: number) => z.number().min(0).max(max).nullable().optional();
const PlayerBody = z.object({
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  position: z.string().max(60).nullable().optional(),
  club: z.string().max(120).nullable().optional(),
  height_cm: num(250),
  weight_kg: num(250),
  guardian_name: z.string().max(120).nullable().optional(),
  goal_water_ml: z.number().int().min(500).max(10000).optional(),
  goal_kcal: z.number().int().min(800).max(8000).optional(),
  goal_protein_g: z.number().int().min(20).max(500).optional(),
  goal_carbs_g: z.number().int().min(20).max(1200).optional(),
  goal_fat_g: z.number().int().min(10).max(400).optional(),
});
const SessionBody = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(["game", "practice", "gym"]),
  duration_min: z.number().int().min(1).max(600),
  rpe: z.number().int().min(1).max(10).nullable().optional(),
  source: z.enum(["manual", "statsports"]).default("manual"),
  distance_m: num(50000),
  hsr_m: num(20000),
  sprints: z.number().int().min(0).max(500).nullable().optional(),
  accelerations: z.number().int().min(0).max(1000).nullable().optional(),
  decelerations: z.number().int().min(0).max(1000).nullable().optional(),
  max_speed_kmh: num(50),
  sprint_distance_m: num(10000),
  hml_distance_m: num(20000),
  dsl: num(5000),
  hr_avg: z.number().int().min(30).max(230).nullable().optional(),
  hr_max: z.number().int().min(30).max(240).nullable().optional(),
});
const SESSION_FIELDS = [
  "date", "type", "duration_min", "rpe", "source", "distance_m", "hsr_m", "sprints", "accelerations", "decelerations",
  "max_speed_kmh", "sprint_distance_m", "hml_distance_m", "dsl", "hr_avg", "hr_max",
] as const;
const RegionVal = z.object({ fat_kg: z.number().nullable(), lean_kg: z.number().nullable() });
const DexaBody = z.object({
  scan_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scanner: z.string().max(120).nullable().optional(),
  clinic: z.string().max(120).nullable().optional(),
  total_mass_kg: num(300),
  fat_mass_kg: num(300),
  lean_mass_kg: num(300),
  bone_mass_kg: num(20),
  body_fat_pct: num(100),
  vat_g: num(10000),
  regions: z.record(z.string(), RegionVal).default({}),
});
const GrantBody = z.object({
  email: z.string().email().max(200),
  role: z.enum(ROLES),
  levels: z.partialRecord(z.enum(CATEGORIES), z.enum(["full", "summary", "none"])),
  expires_at: z.string().datetime({ offset: true }).nullable().optional(),
});
const FeedbackBody = z.object({
  kind: z.enum(["problem", "suggestion"]),
  text: z.string().min(1).max(5000),
  page: z.string().max(200).optional(),
});

function dayBounds(req: Request) {
  const start = typeof req.query.start === "string" ? new Date(req.query.start) : null;
  const end = typeof req.query.end === "string" ? new Date(req.query.end) : null;
  if (start && end && !isNaN(+start) && !isNaN(+end) && end > start) return { start, end };
  const s = new Date();
  s.setUTCHours(0, 0, 0, 0);
  return { start: s, end: new Date(+s + 86400000) };
}

async function mealSummary(db: Db, mealId: number) {
  const { rows } = await db.query(
    `SELECT id, at, items, kcal, carbs_g, protein_g, fat_g, source, confirmed, (photo IS NOT NULL) AS has_photo
       FROM meals WHERE id = $1`,
    [mealId],
  );
  return rows[0] ? normalizeMeal(rows[0]) : null;
}
function normalizeMeal(m: Record<string, any>) {
  return { ...m, kcal: Number(m.kcal), carbs_g: Number(m.carbs_g), protein_g: Number(m.protein_g), fat_g: Number(m.fat_g) };
}
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function createApp(db: Db, ai: AiService) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use((req, _res, next) => {
    req.db = db;
    next();
  });
  app.use((req, res, next) => {
    loadUser(req, res, next).catch(next);
  });

  const api = express.Router();

  api.get("/health", h(async (_req, res) => {
    let dbOk = "ok";
    try {
      await db.query("SELECT 1");
    } catch {
      dbOk = "erro";
    }
    res.status(dbOk === "ok" ? 200 : 503).json({ ok: dbOk === "ok", version: APP_VERSION, commit: COMMIT, ai: ai.enabled, db: dbOk });
  }));

  // ---------- Accounts ----------
  api.post("/auth/register", h(async (req, res) => {
    const body = RegisterBody.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "invalid_input", details: body.error.issues });
    const b = body.data;
    const exists = await db.query(`SELECT 1 FROM users WHERE lower(email) = lower($1)`, [b.email]);
    if (exists.rows.length) return res.status(409).json({ error: "email_taken" });
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, name, role, language, units, date_format)
       VALUES (lower($1), $2, $3, $4, $5, $6, $7) RETURNING id`,
      [b.email, await hashPassword(b.password), b.name, b.role, b.language, b.units, b.date_format],
    );
    const id = rows[0].id;
    if (b.role === "player") await db.query(`INSERT INTO players (user_id) VALUES ($1)`, [id]);
    setSessionCookie(res, await createSession(db, id));
    res.status(201).json({ ok: true });
  }));

  api.post("/auth/login", h(async (req, res) => {
    const email = String(req.body?.email ?? "");
    const password = String(req.body?.password ?? "");
    const { rows } = await db.query<{ id: number; password_hash: string }>(
      `SELECT id, password_hash FROM users WHERE lower(email) = lower($1)`,
      [email],
    );
    if (!rows[0] || !(await checkPassword(password, rows[0].password_hash)))
      return res.status(401).json({ error: "invalid_credentials" });
    setSessionCookie(res, await createSession(db, rows[0].id));
    res.json({ ok: true });
  }));

  api.post("/auth/logout", h(async (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await db.query(`DELETE FROM sessions WHERE token = $1`, [token]);
    res.clearCookie(SESSION_COOKIE);
    res.json({ ok: true });
  }));

  api.get("/me", requireUser, h(async (req, res) => {
    const user = req.user!;
    let player = null;
    if (user.role === "player") {
      const { rows } = await db.query(`SELECT * FROM players WHERE user_id = $1`, [user.id]);
      const p = rows[0];
      player = p && {
        ...p,
        height_cm: numOrNull(p.height_cm),
        weight_kg: numOrNull(p.weight_kg),
        birth_date: p.birth_date ? new Date(p.birth_date).toISOString().slice(0, 10) : null,
      };
    }
    res.json({ user, player, ai: ai.enabled, version: APP_VERSION });
  }));

  api.patch("/me", requireUser, h(async (req, res) => {
    const body = PrefsBody.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "invalid_input" });
    const entries = Object.entries(body.data).filter(([, v]) => v !== undefined);
    if (entries.length) {
      const sets = entries.map(([k], i) => `${k} = $${i + 2}`).join(", ");
      await db.query(`UPDATE users SET ${sets} WHERE id = $1`, [req.user!.id, ...entries.map(([, v]) => v)]);
    }
    const { rows } = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [req.user!.id]);
    res.json({ user: rows[0] });
  }));

  api.patch("/me/player", requirePlayer, h(async (req, res) => {
    const body = PlayerBody.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "invalid_input", details: body.error.issues });
    const entries = Object.entries(body.data).filter(([, v]) => v !== undefined);
    if (entries.length) {
      const sets = entries.map(([k], i) => `${k} = $${i + 2}`).join(", ");
      await db.query(`UPDATE players SET ${sets} WHERE user_id = $1`, [req.user!.id, ...entries.map(([, v]) => v)]);
    }
    res.json({ ok: true });
  }));

  // ---------- Chat (player only) ----------
  api.get("/chat", requirePlayer, h(async (req, res) => {
    const { rows } = await db.query(
      `SELECT * FROM (SELECT id, at, sender, kind, body FROM chat_messages WHERE player_id = $1 ORDER BY id DESC LIMIT 100) t ORDER BY id`,
      [req.user!.id],
    );
    const mealIds = rows.filter((m) => m.kind === "meal").map((m) => m.body.meal_id);
    const meals: Record<number, unknown> = {};
    for (const id of mealIds) meals[id] = await mealSummary(db, id);
    res.json({ messages: rows, meals });
  }));

  api.post("/chat/text", requirePlayer, h(async (req, res) => {
    const text = String(req.body?.text ?? "").trim().slice(0, 2000);
    if (!text) return res.status(400).json({ error: "empty" });
    const pid = req.user!.id;
    await db.query(`INSERT INTO chat_messages (player_id, sender, kind, body) VALUES ($1, 'player', 'text', $2)`, [pid, { text }]);
    const ml = parseWater(text);
    if (ml) {
      const { rows } = await db.query<{ id: number }>(`INSERT INTO hydration (player_id, volume_ml) VALUES ($1, $2) RETURNING id`, [pid, ml]);
      await db.query(`INSERT INTO chat_messages (player_id, sender, kind, body) VALUES ($1, 'app', 'water', $2)`, [pid, { volume_ml: ml, hydration_id: rows[0].id }]);
      return res.json({ kind: "water", volume_ml: ml });
    }
    const tags = tagNote(text);
    await db.query(`INSERT INTO notes (player_id, text, tags) VALUES ($1, $2, $3)`, [pid, text, tags.join(",")]);
    await db.query(`INSERT INTO chat_messages (player_id, sender, kind, body) VALUES ($1, 'app', 'note', $2)`, [pid, { tags }]);
    res.json({ kind: "note", tags });
  }));

  api.post("/chat/meal", requirePlayer, upload.single("photo"), h(async (req, res) => {
    const file = req.file;
    if (!file || !/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) return res.status(400).json({ error: "image_required" });
    const pid = req.user!.id;
    let estimate;
    try {
      estimate = await ai.estimateMeal(file.buffer, file.mimetype, req.user!.language);
    } catch (e) {
      console.error("meal estimate failed", e);
      return res.status(502).json({ error: "ai_failed" });
    }
    const items = estimate.items.filter(isValidItem).map((i) => ({ ...cleanItem(i), base_grams: i.grams }));
    const t = totals(items);
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO meals (player_id, photo, photo_type, items, kcal, carbs_g, protein_g, fat_g, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [pid, file.buffer, file.mimetype, JSON.stringify(items), t.kcal, t.carbs_g, t.protein_g, t.fat_g, estimate.source],
    );
    const mealId = rows[0].id;
    await db.query(`INSERT INTO chat_messages (player_id, sender, kind, body) VALUES ($1, 'player', 'meal', $2)`, [pid, { meal_id: mealId }]);
    res.status(201).json({ meal: await mealSummary(db, mealId) });
  }));

  // Only the player who owns a meal can change it, even after confirmation.
  async function ownMeal(req: Request, res: Response) {
    const { rows } = await db.query(`SELECT id, player_id FROM meals WHERE id = $1`, [Number(req.params.id)]);
    if (!rows[0] || rows[0].player_id !== req.user!.id) {
      res.status(404).json({ error: "not_found" });
      return null;
    }
    return rows[0];
  }

  api.patch("/meals/:id", requirePlayer, h(async (req, res) => {
    if (!(await ownMeal(req, res))) return;
    const items: unknown = req.body?.items;
    if (!Array.isArray(items) || items.length > 30 || !items.every(isValidItem)) return res.status(400).json({ error: "invalid_items" });
    const clean = (items as FoodItem[]).map(cleanItem);
    const t = totals(clean);
    await db.query(
      `UPDATE meals SET items = $2, kcal = $3, carbs_g = $4, protein_g = $5, fat_g = $6 WHERE id = $1`,
      [Number(req.params.id), JSON.stringify(clean), t.kcal, t.carbs_g, t.protein_g, t.fat_g],
    );
    res.json({ meal: await mealSummary(db, Number(req.params.id)) });
  }));

  api.post("/meals/:id/confirm", requirePlayer, h(async (req, res) => {
    if (!(await ownMeal(req, res))) return;
    await db.query(`UPDATE meals SET confirmed = true, confirmed_at = now() WHERE id = $1`, [Number(req.params.id)]);
    res.json({ meal: await mealSummary(db, Number(req.params.id)) });
  }));

  api.delete("/meals/:id", requirePlayer, h(async (req, res) => {
    if (!(await ownMeal(req, res))) return;
    const id = Number(req.params.id);
    await db.query(`DELETE FROM chat_messages WHERE player_id = $1 AND kind = 'meal' AND (body->>'meal_id')::int = $2`, [req.user!.id, id]);
    await db.query(`DELETE FROM meals WHERE id = $1`, [id]);
    res.json({ ok: true });
  }));

  api.get("/meals/:id/photo", requireUser, h(async (req, res) => {
    const { rows } = await db.query(`SELECT player_id, photo, photo_type FROM meals WHERE id = $1`, [Number(req.params.id)]);
    const m = rows[0];
    if (!m || !m.photo) return res.status(404).end();
    const levels = await viewerLevels(db, req.user!, m.player_id);
    if (levels.nutrition !== "full") return res.status(404).end();
    res.setHeader("Content-Type", m.photo_type);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(Buffer.from(m.photo));
  }));

  // ---------- Training sessions (manual / STATSports summary) ----------
  async function insertSession(playerId: number, b: z.infer<typeof SessionBody>) {
    const vals = SESSION_FIELDS.map((f) => (b as Record<string, unknown>)[f] ?? null);
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO training_sessions (player_id, ${SESSION_FIELDS.join(", ")})
       VALUES ($1, ${SESSION_FIELDS.map((_, i) => `$${i + 2}`).join(", ")}) RETURNING id`,
      [playerId, ...vals],
    );
    return rows[0].id;
  }

  api.post("/sessions", requirePlayer, h(async (req, res) => {
    const body = SessionBody.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "invalid_input", details: body.error.issues });
    res.status(201).json({ id: await insertSession(req.user!.id, body.data) });
  }));

  // Screenshots of the STATSports app: the AI reads the metrics, the player reviews them in the
  // session form and saves with POST /sessions. Screenshots are not stored.
  // Sorts recent screenshots or screen-recording frames: which ones are STATSports screens.
  api.post("/sessions/screenshot/classify", requirePlayer, upload.array("shots", 16), h(async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length || !files.every((f) => /^image\/(jpeg|png|webp|gif)$/.test(f.mimetype)))
      return res.status(400).json({ error: "image_required" });
    if (!ai.enabled) return res.json({ statsports: null, reason: "ai_disabled" });
    try {
      res.json({ statsports: await ai.classifyScreens(files.map((f) => ({ data: f.buffer, mediaType: f.mimetype }))) });
    } catch (e) {
      console.error("screen classify failed", e);
      res.json({ statsports: null, reason: "ai_failed" });
    }
  }));

  api.post("/sessions/screenshot", requirePlayer, upload.array("shots", 8), h(async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length || !files.every((f) => /^image\/(jpeg|png|webp|gif)$/.test(f.mimetype)))
      return res.status(400).json({ error: "image_required" });
    if (!ai.enabled) return res.json({ extracted: null, reason: "ai_disabled" });
    try {
      const extracted = await ai.readSessionScreenshots(files.map((f) => ({ data: f.buffer, mediaType: f.mimetype })));
      res.json(extracted ? { extracted: sanitizeExtract(extracted) } : { extracted: null, reason: "not_a_session" });
    } catch (e) {
      console.error("screenshot read failed", e);
      res.json({ extracted: null, reason: "ai_failed" });
    }
  }));

  // Import from a GPS export (parsed and confirmed in the app). Skips sessions already stored.
  api.post("/sessions/bulk", requirePlayer, h(async (req, res) => {
    const body = z.array(SessionBody).max(1000).safeParse(req.body?.sessions);
    if (!body.success) return res.status(400).json({ error: "invalid_input", details: body.error.issues.slice(0, 5) });
    let imported = 0;
    let duplicates = 0;
    for (const s of body.data) {
      const dup = await db.query(
        `SELECT 1 FROM training_sessions WHERE player_id = $1 AND date = $2 AND type = $3 AND duration_min = $4
           AND distance_m IS NOT DISTINCT FROM $5::numeric`,
        [req.user!.id, s.date, s.type, s.duration_min, s.distance_m ?? null],
      );
      if (dup.rows.length) {
        duplicates++;
        continue;
      }
      await insertSession(req.user!.id, s);
      imported++;
    }
    res.status(201).json({ imported, duplicates });
  }));

  api.get("/sessions/export.csv", requirePlayer, h(async (req, res) => {
    const sessions = await loadSessions(req.user!.id);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="sportperform-sessions.csv"`);
    res.send(sessionsToCsv(sessions));
  }));

  api.delete("/sessions/:id", requirePlayer, h(async (req, res) => {
    await db.query(`DELETE FROM training_sessions WHERE id = $1 AND player_id = $2`, [Number(req.params.id), req.user!.id]);
    res.json({ ok: true });
  }));

  // ---------- DEXA ----------
  api.post("/dexa/extract", requirePlayer, upload.single("pdf"), h(async (req, res) => {
    const file = req.file;
    if (!file || file.mimetype !== "application/pdf") return res.status(400).json({ error: "pdf_required" });
    if (!ai.enabled) return res.json({ extracted: null, reason: "ai_disabled" });
    try {
      res.json({ extracted: await ai.extractDexa(file.buffer) });
    } catch (e) {
      console.error("dexa extract failed", e);
      res.json({ extracted: null, reason: "ai_failed" });
    }
  }));

  api.post("/dexa", requirePlayer, upload.single("pdf"), h(async (req, res) => {
    let data: unknown = req.body;
    if (typeof req.body?.data === "string") {
      try {
        data = JSON.parse(req.body.data);
      } catch {
        return res.status(400).json({ error: "invalid_input" });
      }
    }
    const body = DexaBody.safeParse(data);
    if (!body.success) return res.status(400).json({ error: "invalid_input", details: body.error.issues });
    const b = body.data;
    const pdf = req.file?.mimetype === "application/pdf" ? req.file.buffer : null;
    const { rows } = await db.query(
      `INSERT INTO dexa_scans (player_id, scan_date, scanner, clinic, total_mass_kg, fat_mass_kg, lean_mass_kg, bone_mass_kg, body_fat_pct, vat_g, regions, pdf)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [req.user!.id, b.scan_date, b.scanner ?? null, b.clinic ?? null, b.total_mass_kg ?? null, b.fat_mass_kg ?? null,
        b.lean_mass_kg ?? null, b.bone_mass_kg ?? null, b.body_fat_pct ?? null, b.vat_g ?? null, JSON.stringify(b.regions), pdf],
    );
    if (b.total_mass_kg) await db.query(`UPDATE players SET weight_kg = $2 WHERE user_id = $1`, [req.user!.id, b.total_mass_kg]);
    res.status(201).json({ id: rows[0].id });
  }));

  // ---------- Player data, filtered by the player's authorizations ----------
  async function loadSessions(playerId: number, sinceDays?: number): Promise<SessionRow[]> {
    const { rows } = await db.query(
      `SELECT * FROM training_sessions WHERE player_id = $1 ${sinceDays ? `AND date >= (CURRENT_DATE - ${Number(sinceDays)})` : ""}
        ORDER BY date DESC, id DESC`,
      [playerId],
    );
    return rows.map((s) => ({
      id: s.id,
      date: new Date(s.date).toISOString().slice(0, 10),
      type: s.type,
      duration_min: s.duration_min,
      rpe: s.rpe,
      source: s.source,
      distance_m: numOrNull(s.distance_m),
      hsr_m: numOrNull(s.hsr_m),
      sprint_distance_m: numOrNull(s.sprint_distance_m),
      sprints: s.sprints,
      accelerations: s.accelerations,
      decelerations: s.decelerations,
      max_speed_kmh: numOrNull(s.max_speed_kmh),
      hml_distance_m: numOrNull(s.hml_distance_m),
      dsl: numOrNull(s.dsl),
      hr_avg: s.hr_avg,
      hr_max: s.hr_max,
      hsr_threshold_kmh: numOrNull(s.hsr_threshold_kmh),
    }));
  }

  /** Everything this viewer may see of a player for a day, plus which categories were read. */
  async function buildPlayerView(viewer: User, playerId: number, levels: Levels, start: Date, end: Date) {
    const pu = await db.query(
      `SELECT u.name, p.* FROM users u JOIN players p ON p.user_id = u.id WHERE u.id = $1`,
      [playerId],
    );
    const p = pu.rows[0];
    if (!p) return null;
    const out: Record<string, unknown> = {
      player: { id: playerId, name: p.name, position: p.position, club: p.club },
      levels,
      range: { start, end },
    };
    const seen: string[] = [];

    if (levels.hydration !== "none") {
      seen.push("hydration");
      const r = await db.query(
        `SELECT id, at, volume_ml FROM hydration WHERE player_id = $1 AND at >= $2 AND at < $3 ORDER BY at`,
        [playerId, start, end],
      );
      const total = r.rows.reduce((a, x) => a + Number(x.volume_ml), 0);
      out.hydration = { total_ml: total, goal_ml: p.goal_water_ml, entries: levels.hydration === "full" ? r.rows : undefined };
    }
    if (levels.nutrition !== "none") {
      seen.push("nutrition");
      const r = await db.query(
        `SELECT id, at, items, kcal, carbs_g, protein_g, fat_g, source, (photo IS NOT NULL) AS has_photo
           FROM meals WHERE player_id = $1 AND confirmed AND at >= $2 AND at < $3 ORDER BY at`,
        [playerId, start, end],
      );
      const meals = r.rows.map(normalizeMeal);
      const t = meals.reduce(
        (a, m) => ({ kcal: a.kcal + m.kcal, carbs_g: a.carbs_g + m.carbs_g, protein_g: a.protein_g + m.protein_g, fat_g: a.fat_g + m.fat_g }),
        { kcal: 0, carbs_g: 0, protein_g: 0, fat_g: 0 },
      );
      out.nutrition = {
        totals: totals([{ name: "t", grams: 0, ...t }]),
        goals: { kcal: p.goal_kcal, protein_g: p.goal_protein_g, carbs_g: p.goal_carbs_g, fat_g: p.goal_fat_g },
        meal_count: meals.length,
        meals: levels.nutrition === "full" ? meals : undefined,
      };
    }
    if (levels.performance !== "none") {
      seen.push("performance");
      const sessions = (await loadSessions(playerId, 35)).map((s) => ({ ...s, load: metricValue(s, "load") }));
      const ac = acuteChronic(sessions);
      const recent = sessions.filter((s) => Date.now() - new Date(s.date + "T12:00:00Z").getTime() < 28 * 86400000);
      out.performance = {
        sessions_28d: recent.length,
        load_7d: ac.load_7d,
        acwr: ac.acwr,
        risk: ac.risk,
        load_basis: ac.basis,
        sessions: levels.performance === "full" ? recent : undefined,
        trends: computeTrends(sessions).map((t) => (levels.performance === "full" ? t : { ...t, series: [] })),
      };
    }
    if (levels.body !== "none") {
      seen.push("body");
      const r = await db.query(
        `SELECT id, scan_date, scanner, clinic, total_mass_kg, fat_mass_kg, lean_mass_kg, bone_mass_kg, body_fat_pct, vat_g, regions
           FROM dexa_scans WHERE player_id = $1 ORDER BY scan_date DESC, id DESC LIMIT 5`,
        [playerId],
      );
      const scans = r.rows.map((s) => ({
        ...s,
        scan_date: new Date(s.scan_date).toISOString().slice(0, 10),
        total_mass_kg: numOrNull(s.total_mass_kg),
        fat_mass_kg: numOrNull(s.fat_mass_kg),
        lean_mass_kg: numOrNull(s.lean_mass_kg),
        bone_mass_kg: numOrNull(s.bone_mass_kg),
        body_fat_pct: numOrNull(s.body_fat_pct),
        vat_g: numOrNull(s.vat_g),
      }));
      out.body =
        levels.body === "full"
          ? { scans }
          : { scans: scans.map((s) => ({ scan_date: s.scan_date, body_fat_pct: s.body_fat_pct, lean_mass_kg: s.lean_mass_kg })) };
    }
    if (levels.notes !== "none") {
      seen.push("notes");
      const r = await db.query(
        `SELECT id, at, text, tags FROM notes WHERE player_id = $1 ORDER BY at DESC LIMIT 20`,
        [playerId],
      );
      out.notes = levels.notes === "full" ? r.rows : r.rows.map((n) => ({ at: n.at, tags: n.tags }));
    }
    return { out, seen };
  }

  async function authorizedView(req: Request, res: Response) {
    const playerId = Number(req.params.id);
    const viewer = req.user!;
    const levels = await viewerLevels(db, viewer, playerId);
    if (!canSeeAnything(levels)) {
      res.status(404).json({ error: "not_found" });
      return null;
    }
    const { start, end } = dayBounds(req);
    const view = await buildPlayerView(viewer, playerId, levels, start, end);
    if (!view) {
      res.status(404).json({ error: "not_found" });
      return null;
    }
    if (viewer.id !== playerId) await logAccess(db, playerId, viewer.id, view.seen);
    return view.out;
  }

  api.get("/players/:id/overview", requireUser, h(async (req, res) => {
    const out = await authorizedView(req, res);
    if (out) res.json(out);
  }));

  // Conversational assistant: answers in the viewer's language using only data the viewer may see.
  api.post("/players/:id/ask", requireUser, h(async (req, res) => {
    const question = String(req.body?.question ?? "").trim().slice(0, 1000);
    if (!question) return res.status(400).json({ error: "empty" });
    const history = (Array.isArray(req.body?.history) ? req.body.history : [])
      .slice(-6)
      .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m.text === "string")
      .map((m: any) => ({ role: m.role as "user" | "assistant", text: String(m.text).slice(0, 2000) }));
    const out = await authorizedView(req, res);
    if (!out) return;
    if (!ai.enabled) return res.json({ answer: null, reason: "ai_disabled" });
    try {
      const answer = await ai.ask({
        data: out,
        question,
        history,
        language: req.user!.language,
        viewerRole: req.user!.role,
        units: req.user!.units,
      });
      res.json({ answer });
    } catch (e) {
      console.error("assistant failed", e);
      res.status(502).json({ error: "ai_failed" });
    }
  }));

  api.get("/shared-players", requireUser, h(async (req, res) => {
    res.json({ players: await sharedPlayers(db, req.user!) });
  }));

  // ---------- Sharing (player only) ----------
  api.get("/grants", requirePlayer, h(async (req, res) => {
    const { rows } = await db.query(
      `SELECT grantee_email, grantee_role, category, level, expires_at, created_at
         FROM grants WHERE player_id = $1 AND revoked_at IS NULL ORDER BY created_at`,
      [req.user!.id],
    );
    const byEmail = new Map<string, any>();
    for (const g of rows) {
      const e = byEmail.get(g.grantee_email) ?? {
        email: g.grantee_email, role: g.grantee_role, expires_at: g.expires_at, created_at: g.created_at, levels: {},
      };
      e.levels[g.category] = g.level;
      byEmail.set(g.grantee_email, e);
    }
    const log = await db.query(
      `SELECT a.at, a.categories, u.name, u.email, u.role FROM access_log a JOIN users u ON u.id = a.viewer_id
        WHERE a.player_id = $1 ORDER BY a.at DESC LIMIT 30`,
      [req.user!.id],
    );
    res.json({ grantees: [...byEmail.values()], access_log: log.rows });
  }));

  api.post("/grants", requirePlayer, h(async (req, res) => {
    const body = GrantBody.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "invalid_input", details: body.error.issues });
    const b = body.data;
    const email = b.email.toLowerCase();
    if (email === req.user!.email.toLowerCase()) return res.status(400).json({ error: "cannot_share_with_self" });
    await db.query(`UPDATE grants SET revoked_at = now() WHERE player_id = $1 AND grantee_email = $2 AND revoked_at IS NULL`, [req.user!.id, email]);
    for (const [category, level] of Object.entries(b.levels)) {
      if (level === "none") continue;
      await db.query(
        `INSERT INTO grants (player_id, grantee_email, grantee_role, category, level, expires_at) VALUES ($1,$2,$3,$4,$5,$6)`,
        [req.user!.id, email, b.role, category, level, b.expires_at ?? null],
      );
    }
    res.status(201).json({ ok: true });
  }));

  api.post("/grants/revoke", requirePlayer, h(async (req, res) => {
    const email = String(req.body?.email ?? "").toLowerCase();
    await db.query(`UPDATE grants SET revoked_at = now() WHERE player_id = $1 AND grantee_email = $2 AND revoked_at IS NULL`, [req.user!.id, email]);
    res.json({ ok: true });
  }));

  // ---------- Problem reports and suggestions ----------
  api.post("/feedback", h(async (req, res) => {
    const body = FeedbackBody.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "invalid_input" });
    const b = body.data;
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO feedback (user_id, kind, text, page, language, app_version) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [req.user?.id ?? null, b.kind, b.text, b.page ?? null, req.user?.language ?? null, APP_VERSION],
    );
    const issueUrl = await createGithubIssue(b.kind, b.text, b.page, req.user);
    if (issueUrl) await db.query(`UPDATE feedback SET github_issue_url = $2 WHERE id = $1`, [rows[0].id, issueUrl]);
    res.status(201).json({ ok: true });
  }));

  app.use("/api", api);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not_found" });
  });
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: "server_error" });
  });
  return app;
}

/** Drops values the AI may misread into impossible ranges, so the form never prefills nonsense. */
export function sanitizeExtract(x: SessionExtract): SessionExtract {
  const inRange = (v: number | null, min: number, max: number) => (v != null && Number.isFinite(v) && v >= min && v <= max ? v : null);
  const int = (v: number | null, min: number, max: number) => {
    const r = inRange(v, min, max);
    return r == null ? null : Math.round(r);
  };
  return {
    date: x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? x.date : null,
    type: x.type === "game" || x.type === "practice" ? x.type : null,
    duration_min: int(x.duration_min, 1, 600),
    distance_m: inRange(x.distance_m, 0, 50000),
    hsr_m: inRange(x.hsr_m, 0, 20000),
    sprint_distance_m: inRange(x.sprint_distance_m, 0, 10000),
    sprints: int(x.sprints, 0, 500),
    accelerations: int(x.accelerations, 0, 1000),
    decelerations: int(x.decelerations, 0, 1000),
    max_speed_kmh: inRange(x.max_speed_kmh, 0, 50),
    hml_distance_m: inRange(x.hml_distance_m, 0, 20000),
    dsl: inRange(x.dsl, 0, 5000),
    hr_avg: int(x.hr_avg, 30, 230),
    hr_max: int(x.hr_max, 30, 240),
  };
}

// Optional: turn each report into a GitHub issue (set GITHUB_TOKEN and GITHUB_REPO=owner/name).
async function createGithubIssue(kind: string, text: string, page: string | undefined, user?: User) {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo) return null;
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      body: JSON.stringify({
        title: `[${kind}] ${text.slice(0, 70)}`,
        body: `${text}\n\n---\nPage: ${page ?? "-"}\nRole: ${user?.role ?? "anonymous"}\nLanguage: ${user?.language ?? "-"}\nVersion: ${APP_VERSION}`,
        labels: [kind === "problem" ? "bug" : "enhancement", "from-app"],
      }),
    });
    if (!r.ok) return null;
    return ((await r.json()) as { html_url: string }).html_url;
  } catch {
    return null;
  }
}
