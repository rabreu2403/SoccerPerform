// Session metrics (stored + derived) and the trend analysis over time.
export interface SessionRow {
  id?: number;
  date: string; // YYYY-MM-DD
  type: "game" | "practice" | "gym";
  duration_min: number;
  rpe?: number | null;
  distance_m?: number | null;
  hsr_m?: number | null;
  sprint_distance_m?: number | null;
  sprints?: number | null;
  accelerations?: number | null;
  decelerations?: number | null;
  max_speed_kmh?: number | null;
  hml_distance_m?: number | null;
  dsl?: number | null;
  hr_avg?: number | null;
  hr_max?: number | null;
}

export type MetricKind = "distance" | "speed" | "count" | "load" | "hr" | "minutes" | "rate";

/** Every metric the app shows: 13 stored + 4 derived. */
export const METRICS: Array<{ key: string; kind: MetricKind; derived?: boolean }> = [
  { key: "duration_min", kind: "minutes" },
  { key: "rpe", kind: "count" },
  { key: "load", kind: "load", derived: true },
  { key: "distance_m", kind: "distance" },
  { key: "distance_per_min", kind: "rate", derived: true },
  { key: "hsr_m", kind: "distance" },
  { key: "hsr_per_min", kind: "rate", derived: true },
  { key: "sprint_distance_m", kind: "distance" },
  { key: "sprints", kind: "count" },
  { key: "max_speed_kmh", kind: "speed" },
  { key: "accelerations", kind: "count" },
  { key: "decelerations", kind: "count" },
  { key: "hi_efforts", kind: "count", derived: true },
  { key: "hml_distance_m", kind: "distance" },
  { key: "dsl", kind: "load" },
  { key: "hr_avg", kind: "hr" },
  { key: "hr_max", kind: "hr" },
];

/** The five key metrics followed over time (like Sonra Lite "trends"). */
export const TREND_METRICS = ["distance_m", "hsr_m", "sprints", "max_speed_kmh", "hi_efforts"] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const has = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function metricValue(s: SessionRow, key: string): number | null {
  switch (key) {
    case "load":
      return has(s.rpe) ? s.rpe * s.duration_min : null;
    case "distance_per_min":
      return has(s.distance_m) && s.duration_min > 0 ? round(s.distance_m / s.duration_min) : null;
    case "hsr_per_min":
      return has(s.hsr_m) && s.duration_min > 0 ? round(s.hsr_m / s.duration_min) : null;
    case "hi_efforts":
      return has(s.accelerations) || has(s.decelerations) ? (s.accelerations ?? 0) + (s.decelerations ?? 0) : null;
    default: {
      const v = (s as unknown as Record<string, unknown>)[key];
      return has(v) ? v : null;
    }
  }
}

const DAY = 86400000;
const ageDays = (date: string, now: Date) => Math.floor((now.getTime() - new Date(date + "T12:00:00Z").getTime()) / DAY);

/**
 * Acute (7 d) : chronic (28 d weekly average) load. Uses session RPE load when the
 * player logs effort, otherwise GPS total distance (common for imported exports).
 * Null without ~3 weeks of history.
 */
export function acuteChronic(sessions: SessionRow[], now = new Date()) {
  const recent = sessions.filter((s) => ageDays(s.date, now) < 28);
  const withRpe = recent.filter((s) => has(s.rpe)).length;
  const withGps = recent.filter((s) => has(s.distance_m)).length;
  const basis: "rpe" | "distance" = withRpe === 0 && withGps > 0 ? "distance" : "rpe";
  const key = basis === "rpe" ? "load" : "distance_m";
  const loadIn = (days: number) =>
    sessions.filter((s) => ageDays(s.date, now) < days).reduce((a, s) => a + (metricValue(s, key) ?? 0), 0);
  const acute = Math.round(loadIn(7));
  const chronicWeekly = loadIn(28) / 4;
  const hasHistory = sessions.some((s) => ageDays(s.date, now) >= 21);
  const acwr = hasHistory && chronicWeekly > 0 ? round(acute / chronicWeekly, 2) : null;
  const risk: "high" | "low" | "ok" | null = acwr == null ? null : acwr > 1.5 ? "high" : acwr < 0.8 ? "low" : "ok";
  return { load_7d: acute, acwr, risk, basis };
}

export type TrendStatus = "improving" | "stable" | "declining" | "not_enough_data";

export interface Trend {
  metric: TrendMetric;
  recent: number | null; // average per session, last 7 days
  baseline: number | null; // average per session, days 7 to 34
  change_pct: number | null;
  status: TrendStatus;
  series: Array<{ date: string; value: number }>; // last 12 sessions with this metric
}

/**
 * Compares the last week with the player's own previous 4 weeks, per metric.
 * Only games and practices count (gym sessions have no GPS data).
 */
export function computeTrends(all: SessionRow[], now = new Date()): Trend[] {
  const field = all.filter((s) => s.type !== "gym").sort((a, b) => a.date.localeCompare(b.date));
  return TREND_METRICS.map((metric) => {
    const withValue = field.map((s) => ({ s, v: metricValue(s, metric) })).filter((x): x is { s: SessionRow; v: number } => x.v != null);
    const recentVals = withValue.filter((x) => ageDays(x.s.date, now) < 7).map((x) => x.v);
    const baseVals = withValue.filter((x) => ageDays(x.s.date, now) >= 7 && ageDays(x.s.date, now) < 35).map((x) => x.v);
    const avg = (xs: number[]) => (xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
    const recent = avg(recentVals);
    const baseline = baseVals.length >= 2 ? avg(baseVals) : null;
    let change_pct: number | null = null;
    let status: TrendStatus = "not_enough_data";
    if (recent != null && baseline != null && baseline > 0) {
      change_pct = round(((recent - baseline) / baseline) * 100);
      status = change_pct > 5 ? "improving" : change_pct < -5 ? "declining" : "stable";
    }
    return { metric, recent, baseline, change_pct, status, series: withValue.slice(-12).map((x) => ({ date: x.s.date, value: x.v })) };
  });
}
