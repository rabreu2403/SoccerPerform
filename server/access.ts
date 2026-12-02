// The single place that decides what a viewer may see of a player's data.
// Every route that returns player data must go through viewerLevels().
import type { Db } from "./db";
import type { User } from "./auth";
import { CATEGORIES, effectiveLevel, type Category, type GrantRow, type Level } from "../shared/sharing";

export type Levels = Record<Category, Level>;

const ALL_FULL = Object.fromEntries(CATEGORIES.map((c) => [c, "full"])) as Levels;

export async function viewerLevels(db: Db, viewer: User, playerId: number): Promise<Levels> {
  if (viewer.role === "player" && viewer.id === playerId) return ALL_FULL;
  const { rows } = await db.query<GrantRow>(
    `SELECT category, level, expires_at, revoked_at FROM grants
      WHERE player_id = $1 AND lower(grantee_email) = lower($2)`,
    [playerId, viewer.email],
  );
  const now = new Date();
  return Object.fromEntries(CATEGORIES.map((c) => [c, effectiveLevel(rows, c, now)])) as Levels;
}

export function canSeeAnything(levels: Levels) {
  return Object.values(levels).some((l) => l !== "none");
}

export async function logAccess(db: Db, playerId: number, viewerId: number, categories: string[]) {
  if (categories.length === 0) return;
  await db.query(`INSERT INTO access_log (player_id, viewer_id, categories) VALUES ($1, $2, $3)`, [
    playerId,
    viewerId,
    categories.join(","),
  ]);
}

/** Players who currently share at least one category with this viewer. */
export async function sharedPlayers(db: Db, viewer: User) {
  const { rows } = await db.query<{ id: number; name: string; position: string | null; club: string | null }>(
    `SELECT DISTINCT u.id, u.name, p.position, p.club
       FROM grants g JOIN users u ON u.id = g.player_id LEFT JOIN players p ON p.user_id = u.id
      WHERE lower(g.grantee_email) = lower($1) AND g.revoked_at IS NULL
        AND g.level <> 'none' AND (g.expires_at IS NULL OR g.expires_at > now())
      ORDER BY u.name`,
    [viewer.email],
  );
  return rows;
}
