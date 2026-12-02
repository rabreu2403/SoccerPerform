import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createDb, type Db } from "../server/db";
import { createApp } from "../server/app";
import { demoAi } from "../server/ai";

let db: Db;
let app: ReturnType<typeof createApp>;
const today = () => {
  const s = new Date();
  s.setHours(0, 0, 0, 0);
  return `start=${s.toISOString()}&end=${new Date(+s + 86400000).toISOString()}`;
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function signup(email: string, role: string, name = email.split("@")[0]) {
  const agent = request.agent(app);
  const r = await agent.post("/api/auth/register").send({ email, password: "senha-segura-1", name, role });
  expect(r.status).toBe(201);
  return agent;
}

beforeAll(async () => {
  db = await createDb(); // in-memory embedded Postgres
  app = createApp(db, demoAi());
});
afterAll(async () => {
  await db.close();
});

describe("accounts", () => {
  it("registers, logs in and keeps preferences", async () => {
    const a = await signup("joao@example.com", "player", "João");
    const me = await a.get("/api/me");
    expect(me.body.user).toMatchObject({ name: "João", role: "player", language: "pt", units: "metric" });
    const upd = await a.patch("/api/me").send({ language: "en", units: "imperial", date_format: "MM/DD/YYYY" });
    expect(upd.body.user).toMatchObject({ language: "en", units: "imperial" });
    await a.post("/api/auth/logout");
    expect((await a.get("/api/me")).status).toBe(401);
    expect((await a.post("/api/auth/login").send({ email: "JOAO@example.com", password: "wrong-password" })).status).toBe(401);
    expect((await a.post("/api/auth/login").send({ email: "JOAO@example.com", password: "senha-segura-1" })).status).toBe(200);
  });
  it("rejects duplicate emails and short passwords", async () => {
    expect((await request(app).post("/api/auth/register").send({ email: "joao@example.com", password: "senha-segura-1", name: "x", role: "player" })).status).toBe(409);
    expect((await request(app).post("/api/auth/register").send({ email: "new@example.com", password: "123", name: "x", role: "player" })).status).toBe(400);
  });
});

describe("chat", () => {
  it("logs water from text and notes otherwise", async () => {
    const a = await signup("ana@example.com", "player");
    expect((await a.post("/api/chat/text").send({ text: "bebi 500 ml" })).body).toEqual({ kind: "water", volume_ml: 500 });
    expect((await a.post("/api/chat/text").send({ text: "2 garrafas" })).body.volume_ml).toBe(1000);
    expect((await a.post("/api/chat/text").send({ text: "joelho com dor" })).body).toEqual({ kind: "note", tags: ["pain"] });
    const ov = await a.get(`/api/players/${(await a.get("/api/me")).body.user.id}/overview?${today()}`);
    expect(ov.body.hydration.total_ml).toBe(1500);
    const chat = await a.get("/api/chat");
    expect(chat.body.messages.map((m: any) => m.kind)).toEqual(["text", "water", "text", "water", "text", "note"]);
  });

  it("estimates a meal photo, lets the player adjust and confirm it", async () => {
    const a = await signup("meal@example.com", "player");
    const up = await a.post("/api/chat/meal").attach("photo", PNG, { filename: "prato.png", contentType: "image/png" });
    expect(up.status).toBe(201);
    const meal = up.body.meal;
    expect(meal.confirmed).toBe(false);
    expect(meal.items.length).toBeGreaterThan(0);

    const pid = (await a.get("/api/me")).body.user.id;
    // Unconfirmed meals do not count yet.
    expect((await a.get(`/api/players/${pid}/overview?${today()}`)).body.nutrition.meal_count).toBe(0);

    const items = [{ name: "Arroz", grams: 200, kcal: 260, carbs_g: 56, protein_g: 5, fat_g: 0.6 }];
    const patched = await a.patch(`/api/meals/${meal.id}`).send({ items });
    expect(patched.body.meal.kcal).toBe(260);
    expect((await a.patch(`/api/meals/${meal.id}`).send({ items: [{ name: "x", grams: -1 }] })).status).toBe(400);
    await a.post(`/api/meals/${meal.id}/confirm`);
    const ov = await a.get(`/api/players/${pid}/overview?${today()}`);
    expect(ov.body.nutrition.meal_count).toBe(1);
    expect(ov.body.nutrition.totals.kcal).toBe(260);
  });

  it("rejects non-image uploads", async () => {
    const a = await signup("bad@example.com", "player");
    const r = await a.post("/api/chat/meal").attach("photo", Buffer.from("hello"), { filename: "x.txt", contentType: "text/plain" });
    expect(r.status).toBe(400);
  });
});

describe("authorizations", () => {
  let player: ReturnType<typeof request.agent>;
  let coach: ReturnType<typeof request.agent>;
  let nutri: ReturnType<typeof request.agent>;
  let playerId: number;
  let mealId: number;

  beforeAll(async () => {
    player = await signup("craque@example.com", "player", "Craque");
    coach = await signup("tecnico@example.com", "head_coach", "Técnico");
    nutri = await signup("nutri@example.com", "nutritionist", "Nutri");
    playerId = (await player.get("/api/me")).body.user.id;
    await player.post("/api/chat/text").send({ text: "bebi 1 litro" });
    await player.post("/api/chat/text").send({ text: "dormi mal, estou cansado" });
    const up = await player.post("/api/chat/meal").attach("photo", PNG, { filename: "p.png", contentType: "image/png" });
    mealId = up.body.meal.id;
    await player.post(`/api/meals/${mealId}/confirm`);
    await player.post("/api/sessions").send({ date: new Date().toISOString().slice(0, 10), type: "practice", duration_min: 90, rpe: 7, distance_m: 8000 });
    await player.post("/api/dexa").send({ scan_date: "2026-11-01", body_fat_pct: 11.2, lean_mass_kg: 60.1, fat_mass_kg: 7.9, total_mass_kg: 71 });
  });

  it("shows nothing before the player authorizes", async () => {
    expect((await coach.get(`/api/players/${playerId}/overview`)).status).toBe(404);
    expect((await coach.get("/api/shared-players")).body.players).toEqual([]);
    expect((await coach.get(`/api/meals/${mealId}/photo`)).status).toBe(404);
  });

  it("other roles cannot use player-only actions", async () => {
    expect((await coach.post("/api/chat/text").send({ text: "bebi 500 ml" })).status).toBe(403);
    expect((await nutri.patch(`/api/meals/${mealId}`).send({ items: [] })).status).toBe(403);
  });

  it("applies category and level from the grant", async () => {
    await player.post("/api/grants").send({
      email: "tecnico@example.com",
      role: "head_coach",
      levels: { performance: "full", hydration: "summary", body: "summary", nutrition: "none", notes: "none" },
    });
    expect((await coach.get("/api/shared-players")).body.players.map((p: any) => p.name)).toEqual(["Craque"]);
    const ov = (await coach.get(`/api/players/${playerId}/overview?${today()}`)).body;
    expect(ov.performance.sessions).toHaveLength(1);
    expect(ov.hydration.total_ml).toBe(1000);
    expect(ov.hydration.entries).toBeUndefined(); // summary only
    expect(ov.body.scans[0]).toEqual({ scan_date: "2026-11-01", body_fat_pct: 11.2, lean_mass_kg: 60.1 });
    expect(ov.nutrition).toBeUndefined();
    expect(ov.notes).toBeUndefined();
    expect((await coach.get(`/api/meals/${mealId}/photo`)).status).toBe(404);
  });

  it("gives the nutritionist full meals and photos", async () => {
    await player.post("/api/grants").send({ email: "nutri@example.com", role: "nutritionist", levels: { nutrition: "full", hydration: "full" } });
    const ov = (await nutri.get(`/api/players/${playerId}/overview?${today()}`)).body;
    expect(ov.nutrition.meals).toHaveLength(1);
    expect((await nutri.get(`/api/meals/${mealId}/photo`)).status).toBe(200);
  });

  it("records every third-party access for the player", async () => {
    const g = (await player.get("/api/grants")).body;
    expect(g.grantees.map((x: any) => x.email).sort()).toEqual(["nutri@example.com", "tecnico@example.com"]);
    expect(g.access_log.length).toBeGreaterThanOrEqual(2);
    expect(g.access_log[0]).toHaveProperty("categories");
  });

  it("cuts access immediately on revoke", async () => {
    await player.post("/api/grants/revoke").send({ email: "tecnico@example.com" });
    expect((await coach.get(`/api/players/${playerId}/overview`)).status).toBe(404);
    expect((await coach.get("/api/shared-players")).body.players).toEqual([]);
  });

  it("respects expiry dates", async () => {
    await player.post("/api/grants").send({ email: "tecnico@example.com", role: "head_coach", levels: { performance: "full" }, expires_at: "2020-01-01T00:00:00Z" });
    expect((await coach.get(`/api/players/${playerId}/overview`)).status).toBe(404);
  });

  it("updating a grant replaces previous levels", async () => {
    await player.post("/api/grants").send({ email: "nutri@example.com", role: "nutritionist", levels: { nutrition: "summary" } });
    const ov = (await nutri.get(`/api/players/${playerId}/overview?${today()}`)).body;
    expect(ov.nutrition.meals).toBeUndefined();
    expect(ov.hydration).toBeUndefined();
  });

  it("player sees own notes, nobody else does", async () => {
    const own = (await player.get(`/api/players/${playerId}/overview`)).body;
    expect(own.notes[0].tags).toBe("sleep,fatigue");
  });
});

describe("feedback", () => {
  it("stores problem reports", async () => {
    const r = await request(app).post("/api/feedback").send({ kind: "problem", text: "botão não funciona", page: "/chat" });
    expect(r.status).toBe(201);
    const { rows } = await db.query(`SELECT kind, text FROM feedback`);
    expect(rows).toContainEqual({ kind: "problem", text: "botão não funciona" });
  });
});

describe("training load", () => {
  it("only reports acute:chronic ratio with 3+ weeks of history", async () => {
    const a = await signup("load@example.com", "player");
    const pid = (await a.get("/api/me")).body.user.id;
    const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    await a.post("/api/sessions").send({ date: day(1), type: "practice", duration_min: 60, rpe: 6 });
    expect((await a.get(`/api/players/${pid}/overview`)).body.performance.acwr).toBeNull();
    for (const n of [8, 15, 22]) await a.post("/api/sessions").send({ date: day(n), type: "practice", duration_min: 60, rpe: 6 });
    expect((await a.get(`/api/players/${pid}/overview`)).body.performance.acwr).toBe(1);
  });
});

describe("GPS import, export, trends and assistant", () => {
  it("imports sessions in bulk without duplicates and exports them as CSV", async () => {
    const a = await signup("gps@example.com", "player");
    const sessions = [
      { date: "2026-11-20", type: "game", duration_min: 90, distance_m: 10200, sprints: 22, hr_max: 196, source: "statsports" },
      { date: "2026-11-22", type: "practice", duration_min: 60, distance_m: 6000, hml_distance_m: 900, dsl: 180, source: "statsports" },
    ];
    expect((await a.post("/api/sessions/bulk").send({ sessions })).body).toEqual({ imported: 2, duplicates: 0 });
    expect((await a.post("/api/sessions/bulk").send({ sessions })).body).toEqual({ imported: 0, duplicates: 2 });
    expect((await a.post("/api/sessions/bulk").send({ sessions: [{ date: "x" }] })).status).toBe(400);
    const csv = await a.get("/api/sessions/export.csv");
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.text.split("\n")[0]).toContain("hml_distance_m");
    expect(csv.text).toContain("2026-11-20,game,90");
  });

  it("returns trends with series only at full level", async () => {
    const p = await signup("trend@example.com", "player", "Trend");
    const r = await signup("scout@example.com", "recruiter");
    const pid = (await p.get("/api/me")).body.user.id;
    const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    for (const n of [2, 9, 16]) await p.post("/api/sessions").send({ date: day(n), type: "game", duration_min: 90, distance_m: 9000 + n });
    const own = (await p.get(`/api/players/${pid}/overview`)).body.performance.trends;
    expect(own.map((t: any) => t.metric)).toEqual(["distance_m", "hsr_m", "sprints", "max_speed_kmh", "hi_efforts"]);
    expect(own[0].series.length).toBe(3);
    await p.post("/api/grants").send({ email: "scout@example.com", role: "recruiter", levels: { performance: "summary" } });
    const seen = (await r.get(`/api/players/${pid}/overview`)).body.performance;
    expect(seen.trends[0].series).toEqual([]);
    expect(seen.sessions).toBeUndefined();
  });

  it("assistant respects authorization and AI availability", async () => {
    const p = await signup("ask@example.com", "player");
    const other = await signup("stranger@example.com", "head_coach");
    const pid = (await p.get("/api/me")).body.user.id;
    expect((await other.post(`/api/players/${pid}/ask`).send({ question: "how is he?" })).status).toBe(404);
    expect((await p.post(`/api/players/${pid}/ask`).send({ question: "how am I doing?" })).body).toEqual({ answer: null, reason: "ai_disabled" });
  });
});

describe("assistant with AI", () => {
  it("passes only authorized data and the viewer's language", async () => {
    let captured: any = null;
    const ai = { ...demoAi(), enabled: true, ask: async (input: any) => ((captured = input), "ok") };
    const app2 = createApp(db, ai);
    const p = request.agent(app2);
    await p.post("/api/auth/register").send({ email: "aiplayer@example.com", password: "senha-segura-1", name: "AI", role: "player" });
    await p.post("/api/chat/text").send({ text: "joelho com dor" });
    const c = request.agent(app2);
    await c.post("/api/auth/register").send({ email: "aicoach@example.com", password: "senha-segura-1", name: "C", role: "fitness_coach", language: "en" });
    const pid = (await p.get("/api/me")).body.user.id;
    await p.post("/api/grants").send({ email: "aicoach@example.com", role: "fitness_coach", levels: { performance: "full" } });
    const r = await c.post(`/api/players/${pid}/ask`).send({ question: "Is he overloaded?", history: [{ role: "user", text: "hi" }, { role: "assistant", text: "hello" }] });
    expect(r.body.answer).toBe("ok");
    expect(captured.language).toBe("en");
    expect(captured.history).toHaveLength(2);
    expect(captured.data.performance).toBeDefined();
    expect(captured.data.notes).toBeUndefined();
    expect(captured.data.hydration).toBeUndefined();
  });
});

describe("STATSports screenshot import", () => {
  const extract = {
    date: "2026-11-30", type: "game" as const, duration_min: 93.6, distance_m: 10432, hsr_m: 812, sprint_distance_m: 240,
    sprints: 21, accelerations: 44, decelerations: 39, max_speed_kmh: 31.4, hml_distance_m: 1800, dsl: 390, hr_avg: 162, hr_max: 999,
  };

  it("reads screenshots with the AI and returns values for review without saving", async () => {
    let received = 0;
    const ai = { ...demoAi(), enabled: true, readSessionScreenshots: async (imgs: any[]) => ((received = imgs.length), extract) };
    const a = request.agent(createApp(db, ai));
    await a.post("/api/auth/register").send({ email: "shots@example.com", password: "senha-segura-1", name: "S", role: "player" });
    const r = await a.post("/api/sessions/screenshot")
      .attach("shots", PNG, { filename: "1.png", contentType: "image/png" })
      .attach("shots", PNG, { filename: "2.png", contentType: "image/png" });
    expect(received).toBe(2);
    expect(r.body.extracted).toMatchObject({ date: "2026-11-30", type: "game", duration_min: 94, distance_m: 10432, sprints: 21 });
    expect(r.body.extracted.hr_max).toBeNull(); // impossible value dropped
    const pid = (await a.get("/api/me")).body.user.id;
    expect((await a.get(`/api/players/${pid}/overview`)).body.performance.sessions_28d).toBe(0);
  });

  it("explains when the images are not a session, AI is off, or input is wrong", async () => {
    const notSession = request.agent(createApp(db, { ...demoAi(), enabled: true, readSessionScreenshots: async () => null }));
    await notSession.post("/api/auth/register").send({ email: "shots2@example.com", password: "senha-segura-1", name: "S", role: "player" });
    expect((await notSession.post("/api/sessions/screenshot").attach("shots", PNG, { filename: "1.png", contentType: "image/png" })).body)
      .toEqual({ extracted: null, reason: "not_a_session" });
    expect((await notSession.post("/api/sessions/screenshot").attach("shots", Buffer.from("x"), { filename: "a.txt", contentType: "text/plain" })).status).toBe(400);

    const a = await signup("shots3@example.com", "player");
    expect((await a.post("/api/sessions/screenshot").attach("shots", PNG, { filename: "1.png", contentType: "image/png" })).body)
      .toEqual({ extracted: null, reason: "ai_disabled" });
    const coach = await signup("shots4@example.com", "head_coach");
    expect((await coach.post("/api/sessions/screenshot").attach("shots", PNG, { filename: "1.png", contentType: "image/png" })).status).toBe(403);
  });
});

describe("sorting screenshots and recording frames", () => {
  it("flags which images are STATSports screens", async () => {
    const ai = { ...demoAi(), enabled: true, classifyScreens: async (imgs: any[]) => imgs.map((_: unknown, i: number) => i !== 1) };
    const a = request.agent(createApp(db, ai));
    await a.post("/api/auth/register").send({ email: "sort@example.com", password: "senha-segura-1", name: "S", role: "player" });
    let req = a.post("/api/sessions/screenshot/classify");
    for (let i = 0; i < 3; i++) req = req.attach("shots", PNG, { filename: `${i}.png`, contentType: "image/png" });
    expect((await req).body).toEqual({ statsports: [true, false, true] });
  });

  it("falls back to manual selection without AI", async () => {
    const a = await signup("sort2@example.com", "player");
    const r = await a.post("/api/sessions/screenshot/classify").attach("shots", PNG, { filename: "1.png", contentType: "image/png" });
    expect(r.body).toEqual({ statsports: null, reason: "ai_disabled" });
  });
});
