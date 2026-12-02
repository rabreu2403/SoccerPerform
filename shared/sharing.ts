// Data categories and the default sharing matrix from the product spec.
export const CATEGORIES = [
  "performance", // games and practice (GPS)
  "recovery", // recovery and sleep (Whoop)
  "body", // body composition (DEXA)
  "nutrition", // meals and macros
  "hydration",
  "vitals",
  "notes", // personal notes: never shared by default
  "goals", // goals and weekly report
] as const;
export type Category = (typeof CATEGORIES)[number];

export const ROLES = [
  "head_coach",
  "assistant_coach",
  "fitness_coach",
  "nutritionist",
  "recruiter",
  "parent",
] as const;
export type GranteeRole = (typeof ROLES)[number];
export type UserRole = "player" | GranteeRole;

export type Level = "full" | "summary" | "none";

export const DEFAULT_MATRIX: Record<GranteeRole, Record<Category, Level>> = {
  head_coach: { performance: "full", recovery: "summary", body: "summary", nutrition: "none", hydration: "summary", vitals: "summary", notes: "none", goals: "full" },
  assistant_coach: { performance: "full", recovery: "none", body: "none", nutrition: "none", hydration: "none", vitals: "none", notes: "none", goals: "summary" },
  fitness_coach: { performance: "full", recovery: "full", body: "full", nutrition: "summary", hydration: "full", vitals: "full", notes: "none", goals: "full" },
  nutritionist: { performance: "none", recovery: "summary", body: "full", nutrition: "full", hydration: "full", vitals: "none", notes: "none", goals: "full" },
  recruiter: { performance: "summary", recovery: "none", body: "summary", nutrition: "none", hydration: "none", vitals: "none", notes: "none", goals: "summary" },
  parent: { performance: "summary", recovery: "summary", body: "summary", nutrition: "summary", hydration: "summary", vitals: "summary", notes: "none", goals: "full" },
};

export interface GrantRow {
  category: string;
  level: string;
  expires_at: string | Date | null;
  revoked_at: string | Date | null;
}

/** Effective level for one category given the grants a viewer holds for a player. */
export function effectiveLevel(grants: GrantRow[], category: Category, now = new Date()): Level {
  let best: Level = "none";
  for (const g of grants) {
    if (g.category !== category || g.revoked_at) continue;
    if (g.expires_at && new Date(g.expires_at) <= now) continue;
    if (g.level === "full") return "full";
    if (g.level === "summary") best = "summary";
  }
  return best;
}
