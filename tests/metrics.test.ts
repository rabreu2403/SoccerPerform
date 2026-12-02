import { describe, expect, it } from "vitest";
import { acuteChronic, computeTrends, metricValue, METRICS, type SessionRow } from "../shared/metrics";
import { parseSessionCsv, sessionsToCsv, splitCsv } from "../shared/sessionCsv";

const now = new Date("2026-12-02T15:00:00Z");
const day = (n: number) => new Date(now.getTime() - n * 86400000).toISOString().slice(0, 10);
const s = (n: number, extra: Partial<SessionRow> = {}): SessionRow => ({ date: day(n), type: "practice", duration_min: 90, rpe: 6, ...extra });

describe("metrics", () => {
  it("offers 16+ metrics, derived ones included", () => {
    expect(METRICS.length).toBeGreaterThanOrEqual(16);
    const x = s(0, { distance_m: 9000, hsr_m: 450, accelerations: 30, decelerations: 25 });
    expect(metricValue(x, "load")).toBe(540);
    expect(metricValue(x, "distance_per_min")).toBe(100);
    expect(metricValue(x, "hsr_per_min")).toBe(5);
    expect(metricValue(x, "hi_efforts")).toBe(55);
    expect(metricValue(s(0), "hi_efforts")).toBeNull();
  });

  it("flags improving, stable and declining against the player's own baseline", () => {
    const sessions = [
      ...[10, 14, 20, 27].map((n) => s(n, { distance_m: 8000, sprints: 20, max_speed_kmh: 30, hsr_m: 400 })),
      ...[1, 3].map((n) => s(n, { distance_m: 9200, sprints: 14, max_speed_kmh: 30.5, hsr_m: 300 })),
      s(2, { type: "gym", distance_m: 100 }), // gym sessions do not count
    ];
    const t = Object.fromEntries(computeTrends(sessions, now).map((x) => [x.metric, x]));
    expect(t.distance_m).toMatchObject({ recent: 9200, baseline: 8000, change_pct: 15, status: "improving" });
    expect(t.sprints.status).toBe("declining");
    expect(t.max_speed_kmh.status).toBe("stable");
    expect(t.hi_efforts.status).toBe("not_enough_data");
    expect(t.distance_m.series).toHaveLength(6);
  });

  it("needs history before judging load", () => {
    expect(acuteChronic([s(1)], now)).toEqual({ load_7d: 540, acwr: null, risk: null, basis: "rpe" });
    const spike = [s(25), s(18), s(11), s(1), s(2), s(3), s(4)];
    expect(acuteChronic(spike, now).risk).toBe("high");
    // GPS-only imports fall back to distance.
    const gps = [25, 18, 11, 4].map((n) => s(n, { rpe: null, distance_m: 8000 }));
    expect(acuteChronic(gps, now)).toEqual({ load_7d: 8000, acwr: 1, risk: "ok", basis: "distance" });
  });
});

describe("session CSV", () => {
  it("reads a STATSports-style export", () => {
    const csv = [
      "Player Name,Session Date,Session Type,Duration,Total Distance,HSR Distance,Sprint Distance,Sprints,Accelerations,Decelerations,Max Speed,HML Distance,Dynamic Stress Load,Max Heart Rate",
      'Joao,2026-11-28,Match,01:32:00,"10,512",812.4,231,24,48,41,31.8,1890,402,198',
      "Joao,2026-11-26,Training MD-2,65,6421,350,90,9,30,28,8.1,950,210,185",
      "Joao,,Training,65,6421,350,90,9,30,28,29,950,210,185",
    ].join("\n");
    const r = parseSessionCsv(csv, { dayFirst: true });
    expect(r.skipped).toBe(1);
    expect(r.rows[0]).toMatchObject({ date: "2026-11-28", type: "game", duration_min: 92, distance_m: 10512, hsr_m: 812.4, sprints: 24, max_speed_kmh: 31.8, hml_distance_m: 1890, dsl: 402, hr_max: 198 });
    expect(r.rows[1]).toMatchObject({ type: "practice", duration_min: 65, max_speed_kmh: 29.2 }); // m/s converted
    expect(r.mapped.distance_m).toBe("Total Distance");
  });

  it("handles semicolons, decimal commas, km and day-first dates", () => {
    const csv = "Data;Tipo;Duração;Distância total;Velocidade máxima\n28/11/2026;Jogo;90;10,5;31,2\n";
    const r = parseSessionCsv(csv, { dayFirst: true });
    expect(r.rows[0]).toMatchObject({ date: "2026-11-28", type: "game", duration_min: 90, distance_m: 10500, max_speed_kmh: 31.2 });
  });

  it("uses the player's date order for ambiguous dates", () => {
    const csv = "Date,Duration\n03/04/2026,60\n";
    expect(parseSessionCsv(csv, { dayFirst: false }).rows[0].date).toBe("2026-03-04");
    expect(parseSessionCsv(csv, { dayFirst: true }).rows[0].date).toBe("2026-04-03");
  });

  it("round-trips through export", () => {
    const rows: SessionRow[] = [s(1, { distance_m: 9000, sprints: 12 })];
    const back = parseSessionCsv(sessionsToCsv(rows), { dayFirst: false });
    expect(back.rows[0]).toMatchObject({ date: rows[0].date, duration_min: 90, rpe: 6, distance_m: 9000, sprints: 12 });
    expect(splitCsv('a,"b,""c"""\n')).toEqual([["a", 'b,"c"']]);
  });
});
