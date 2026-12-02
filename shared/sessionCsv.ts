// Reads session exports from STATSports (Sonra / Apex) and similar GPS tools.
// Column names vary between versions and languages, so headers are matched by alias.
import type { SessionRow } from "./metrics";

const ALIASES: Record<string, string[]> = {
  date: ["date", "sessiondate", "day", "data", "fecha", "startdate", "starttime"],
  type: ["sessiontype", "type", "activity", "sessionname", "session", "drill", "drillname", "tipo"],
  duration_min: ["duration", "durationmin", "durationmins", "totalduration", "totaltime", "minutes", "time", "duracao", "duracion"],
  rpe: ["rpe", "srpe"],
  distance_m: ["totaldistance", "totaldistancem", "distance", "distancem", "distanciatotal", "distancia"],
  hsr_m: ["hsr", "hsrdistance", "hsrm", "highspeedrunning", "highspeedrunningdistance", "highspeeddistance", "highspeedrunninghsr", "hsrdistancem"],
  sprint_distance_m: ["sprintdistance", "sprintdistancem", "distanciadesprint"],
  sprints: ["sprints", "noofsprints", "numberofsprints", "sprintcount", "sprintefforts", "totalsprints"],
  accelerations: ["accelerations", "accels", "noofaccelerations", "numberofaccelerations", "accelerationsabs", "aceleracoes", "aceleraciones"],
  decelerations: ["decelerations", "decels", "noofdecelerations", "numberofdecelerations", "desaceleracoes", "desaceleraciones"],
  max_speed_kmh: ["maxspeed", "maxspeedkmh", "maxspeedkph", "topspeed", "maxvelocity", "maximumspeed", "velocidademaxima", "velocidadmaxima", "maxspeedms"],
  hml_distance_m: ["hmldistance", "hmldistancem", "hml"],
  dsl: ["dynamicstressload", "dsl"],
  hr_avg: ["avgheartrate", "averageheartrate", "hravg", "avghr", "heartrateavg"],
  hr_max: ["maxheartrate", "maximumheartrate", "hrmax", "maxhr", "heartratemax"],
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

export function splitCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

function toNumber(raw: string | undefined, decimalComma: boolean): number | null {
  if (raw == null) return null;
  let s = raw.trim();
  if (!s || s === "-") return null;
  if (decimalComma) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "95", "95.5", "01:35:00", "35:20" -> minutes */
function toMinutes(raw: string | undefined, decimalComma: boolean): number | null {
  if (!raw) return null;
  const s = raw.trim();
  const parts = s.split(":");
  if (parts.length === 3) return Math.round(Number(parts[0]) * 60 + Number(parts[1]) + Number(parts[2]) / 60);
  if (parts.length === 2) return Math.round(Number(parts[0]) + Number(parts[1]) / 60);
  const n = toNumber(s, decimalComma);
  return n == null ? null : Math.round(n);
}

function toDate(raw: string | undefined, dayFirst: boolean): string | null {
  if (!raw) return null;
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    let [a, b] = [Number(m[1]), Number(m[2])];
    if (a > 12) dayFirst = true;
    else if (b > 12) dayFirst = false;
    const [d, mo] = dayFirst ? [a, b] : [b, a];
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  return null;
}

export interface CsvImportResult {
  rows: SessionRow[];
  mapped: Record<string, string>; // field -> original header
  skipped: number;
}

export function parseSessionCsv(text: string, opts: { dayFirst: boolean }): CsvImportResult {
  const table = splitCsv(text.replace(/^﻿/, ""));
  if (table.length < 2) return { rows: [], mapped: {}, skipped: 0 };
  const headers = table[0].map((h) => h.trim());
  const normHeaders = headers.map(norm);
  const col: Record<string, number> = {};
  const mapped: Record<string, string> = {};
  for (const [field, aliases] of Object.entries(ALIASES)) {
    const idx = normHeaders.findIndex((h) => aliases.includes(h));
    if (idx >= 0) {
      col[field] = idx;
      mapped[field] = headers[idx];
    }
  }
  const body = table.slice(1);
  // Decimal comma when numbers look like "1234,5" and the file isn't comma-separated.
  const sample = body.slice(0, 5).flat().join(" ");
  const decimalComma = /\d,\d{1,2}(\s|$)/.test(sample) && !/\d\.\d/.test(sample);
  const speedInMs = norm(mapped.max_speed_kmh ?? "").endsWith("ms");

  const rows: SessionRow[] = [];
  let skipped = 0;
  for (const r of body) {
    const get = (f: string) => (col[f] == null ? undefined : r[col[f]]);
    const num = (f: string) => toNumber(get(f), decimalComma);
    const date = toDate(get("date"), opts.dayFirst);
    const duration = toMinutes(get("duration_min"), decimalComma);
    if (!date || !duration || duration <= 0 || duration > 600) {
      skipped++;
      continue;
    }
    const typeRaw = norm(get("type") ?? "");
    const type: SessionRow["type"] = /match|game|jogo|partida|partido|fixture/.test(typeRaw)
      ? "game"
      : /gym|academia|gimnasio|weights/.test(typeRaw)
        ? "gym"
        : "practice";
    let distance = num("distance_m");
    if (distance != null && distance > 0 && distance < 50) distance = distance * 1000; // km
    let maxSpeed = num("max_speed_kmh");
    if (maxSpeed != null && (speedInMs || maxSpeed < 13)) maxSpeed = Math.round(maxSpeed * 3.6 * 10) / 10; // m/s
    const int = (f: string) => {
      const v = num(f);
      return v == null ? null : Math.round(v);
    };
    rows.push({
      date,
      type,
      duration_min: duration,
      rpe: (() => {
        const v = int("rpe");
        return v != null && v >= 1 && v <= 10 ? v : null;
      })(),
      distance_m: distance,
      hsr_m: num("hsr_m"),
      sprint_distance_m: num("sprint_distance_m"),
      sprints: int("sprints"),
      accelerations: int("accelerations"),
      decelerations: int("decelerations"),
      max_speed_kmh: maxSpeed,
      hml_distance_m: num("hml_distance_m"),
      dsl: num("dsl"),
      hr_avg: int("hr_avg"),
      hr_max: int("hr_max"),
    });
  }
  return { rows, mapped, skipped };
}

const CSV_FIELDS = [
  "date", "type", "duration_min", "rpe", "distance_m", "hsr_m", "sprint_distance_m", "sprints",
  "accelerations", "decelerations", "max_speed_kmh", "hml_distance_m", "dsl", "hr_avg", "hr_max",
] as const;

export function sessionsToCsv(rows: SessionRow[]): string {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [CSV_FIELDS.join(","), ...rows.map((r) => CSV_FIELDS.map((f) => esc((r as unknown as Record<string, unknown>)[f])).join(","))].join("\n") + "\n";
}
