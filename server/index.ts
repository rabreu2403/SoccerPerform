import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import express from "express";
import { createDb } from "./db";
import { createApp } from "./app";
import { aiFromEnv } from "./ai";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isProd = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 5000);

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl && isProd && !process.env.ALLOW_EMBEDDED_DB)
  throw new Error("DATABASE_URL is required in production. On Replit, add a PostgreSQL database to the project (Tools > Database).");
if (!dbUrl) console.warn("DATABASE_URL not set: using the embedded database in ./.data (fine for testing, not for production).");
const db = await createDb({ url: dbUrl, dataDir: dbUrl ? undefined : path.join(root, ".data") });
const ai = aiFromEnv();
if (!ai.enabled) console.warn("ANTHROPIC_API_KEY not set: meal photos get a demo estimate and DEXA PDFs need manual entry.");

const app = createApp(db, ai);

if (isProd) {
  const dist = path.join(root, "dist");
  if (!existsSync(dist)) throw new Error("Run `npm run build` before `npm start`.");
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
}

app.listen(port, "0.0.0.0", () => console.log(`AI Soccer Performance running on http://localhost:${port}`));
