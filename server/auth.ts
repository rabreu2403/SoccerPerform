import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { NextFunction, Request, Response } from "express";
import type { Db } from "./db";

export const SESSION_COOKIE = "asp_session";
const SESSION_DAYS = 30;

export interface User {
  id: number;
  email: string;
  name: string;
  role: string;
  language: string;
  units: "metric" | "imperial";
  date_format: string;
  portion_mode: "grams" | "size";
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
      db: Db;
    }
  }
}

export const USER_COLUMNS = "id, email, name, role, language, units, date_format, portion_mode";

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}
export async function checkPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export async function createSession(db: Db, userId: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await db.query(
    `INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`,
    [token, userId],
  );
  return token;
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_DAYS * 24 * 3600 * 1000,
  });
}

export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    const { rows } = await req.db.query<User>(
      `SELECT ${USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ")}
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = $1 AND s.expires_at > now()`,
      [token],
    );
    if (rows[0]) req.user = rows[0];
  }
  next();
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "not_authenticated" });
  next();
}

export function requirePlayer(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "not_authenticated" });
  if (req.user.role !== "player") return res.status(403).json({ error: "players_only" });
  next();
}
