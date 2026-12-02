import { useState } from "react";
import { api, shrinkImage } from "../api";
import { useApp } from "../context";
import { KM_PER_MILE, toKg, fromKg, formatDate } from "../../../shared/units";
import { parseSessionCsv } from "../../../shared/sessionCsv";
import type { SessionRow } from "../../../shared/metrics";
import { formatMetric } from "./Trends";

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

export function Data() {
  const { t } = useApp();
  const [tab, setTab] = useState<"session" | "import" | "dexa">("session");
  return (
    <div className="page">
      <div className="seg wide">
        <button className={tab === "session" ? "on" : ""} onClick={() => setTab("session")}>🏃 {t("data.sessions")}</button>
        <button className={tab === "import" ? "on" : ""} onClick={() => setTab("import")}>📥 {t("data.import")}</button>
        <button className={tab === "dexa" ? "on" : ""} onClick={() => setTab("dexa")}>🧬 DEXA</button>
      </div>
      {tab === "session" && <SessionForm />}
      {tab === "import" && <ImportCsv />}
      {tab === "dexa" && <DexaForm />}
    </div>
  );
}

function SessionForm() {
  const { me, t } = useApp();
  const imperial = me.user.units === "imperial";
  const empty = { date: new Date().toISOString().slice(0, 10), type: "practice", duration_min: "", rpe: "", distance: "", hsr: "", sprints: "", accelerations: "", decelerations: "", max_speed: "", sprint_distance: "", hml: "", dsl: "", hr_avg: "", hr_max: "" };
  const [f, setF] = useState(empty);
  const [gps, setGps] = useState(false);
  const [msg, setMsg] = useState("");
  const [reading, setReading] = useState(false);
  const [fromShot, setFromShot] = useState(false);

  async function readShots(files: FileList) {
    const list = Array.from(files).slice(0, 4);
    if (!list.length) return;
    setReading(true);
    setMsg("");
    try {
      const form = new FormData();
      for (const file of list) form.append("shots", await shrinkImage(file, 1600), "shot.jpg");
      const r = await api.upload<{ extracted: any; reason?: string }>("/api/sessions/screenshot", form);
      const x = r.extracted;
      if (!x) {
        setMsg(t(r.reason === "ai_disabled" ? "shot.disabled" : r.reason === "not_a_session" ? "shot.not_session" : "shot.failed"));
        return;
      }
      const s = (v: number | null, conv: (n: number) => number = (n) => n, d = 0) =>
        v == null ? "" : String(Math.round(conv(v) * 10 ** d) / 10 ** d);
      const ydConv = (m: number) => (imperial ? m * 1.09361 : m);
      setF({
        ...empty,
        date: x.date ?? empty.date,
        type: x.type ?? "practice",
        duration_min: s(x.duration_min),
        distance: s(x.distance_m, (m) => (imperial ? m / 1000 / KM_PER_MILE : m / 1000), 2),
        hsr: s(x.hsr_m, ydConv),
        sprint_distance: s(x.sprint_distance_m, ydConv),
        hml: s(x.hml_distance_m, ydConv),
        sprints: s(x.sprints),
        accelerations: s(x.accelerations),
        decelerations: s(x.decelerations),
        max_speed: s(x.max_speed_kmh, (k) => (imperial ? k / KM_PER_MILE : k), 1),
        dsl: s(x.dsl),
        hr_avg: s(x.hr_avg),
        hr_max: s(x.hr_max),
      });
      setGps(true);
      setFromShot(true);
      setMsg(t(x.date ? "shot.check" : "shot.check_date"));
    } catch {
      setMsg(t("shot.failed"));
    } finally {
      setReading(false);
    }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const dist = num(f.distance);
    const hsr = num(f.hsr);
    const speed = num(f.max_speed);
    const yd = (v: number | null) => (v == null ? null : imperial ? v / 1.09361 : v);
    try {
      await api.send("POST", "/api/sessions", {
        date: f.date,
        type: f.type,
        duration_min: Number(f.duration_min),
        rpe: num(f.rpe),
        source: gps ? "statsports" : "manual",
        distance_m: dist == null ? null : imperial ? dist * KM_PER_MILE * 1000 : dist * 1000,
        hsr_m: yd(hsr),
        sprint_distance_m: yd(num(f.sprint_distance)),
        hml_distance_m: yd(num(f.hml)),
        dsl: num(f.dsl),
        hr_avg: num(f.hr_avg),
        hr_max: num(f.hr_max),
        sprints: num(f.sprints),
        accelerations: num(f.accelerations),
        decelerations: num(f.decelerations),
        max_speed_kmh: speed == null ? null : imperial ? speed * KM_PER_MILE : speed,
      });
      setF(empty);
      setFromShot(false);
      setMsg(t("common.saved"));
    } catch {
      setMsg(t("error.invalid_input"));
    }
  }

  return (
    <form className={`card stack ${fromShot ? "review" : ""}`} onSubmit={save}>
      <h3>{t("data.new_session")}</h3>
      <label className="file">
        {reading ? t("shot.reading") : `📷 ${t("shot.button")}`}
        <input type="file" accept="image/*" multiple hidden disabled={reading} onChange={(e) => e.target.files && readShots(e.target.files)} />
      </label>
      <p className="hint">{t("shot.hint")}</p>
      {fromShot && msg && <p className="notice">{msg}</p>}
      <div className="grid2">
        <label>{t("data.date")}<input type="date" required value={f.date} onChange={set("date")} /></label>
        <label>
          {t("data.type")}
          <select value={f.type} onChange={set("type")}>
            <option value="game">{t("session.game")}</option>
            <option value="practice">{t("session.practice")}</option>
            <option value="gym">{t("session.gym")}</option>
          </select>
        </label>
        <label>{t("data.duration")}<input type="number" min={1} max={600} required value={f.duration_min} onChange={set("duration_min")} /></label>
        <label>{t("data.rpe")}<input type="number" min={1} max={10} value={f.rpe} onChange={set("rpe")} /></label>
      </div>
      <label className="check">
        <input type="checkbox" checked={gps} onChange={(e) => setGps(e.target.checked)} /> {t("data.has_gps")}
      </label>
      {gps && (
        <>
          <p className="hint">{t("data.gps_hint")}</p>
          <div className="grid2">
            <label>{t("data.distance")} ({imperial ? "mi" : "km"})<input inputMode="decimal" value={f.distance} onChange={set("distance")} /></label>
            <label>{t("data.hsr")} ({imperial ? "yd" : "m"})<input inputMode="decimal" value={f.hsr} onChange={set("hsr")} /></label>
            <label>{t("data.sprints")}<input type="number" min={0} value={f.sprints} onChange={set("sprints")} /></label>
            <label>{t("data.max_speed")} ({imperial ? "mph" : "km/h"})<input inputMode="decimal" value={f.max_speed} onChange={set("max_speed")} /></label>
            <label>{t("data.accelerations")}<input type="number" min={0} value={f.accelerations} onChange={set("accelerations")} /></label>
            <label>{t("data.decelerations")}<input type="number" min={0} value={f.decelerations} onChange={set("decelerations")} /></label>
            <label>{t("metric.sprint_distance_m")} ({imperial ? "yd" : "m"})<input inputMode="decimal" value={f.sprint_distance} onChange={set("sprint_distance")} /></label>
            <label>{t("metric.hml_distance_m")} ({imperial ? "yd" : "m"})<input inputMode="decimal" value={f.hml} onChange={set("hml")} /></label>
            <label>{t("metric.dsl")}<input inputMode="decimal" value={f.dsl} onChange={set("dsl")} /></label>
            <label>{t("metric.hr_avg")} (bpm)<input type="number" min={30} max={230} value={f.hr_avg} onChange={set("hr_avg")} /></label>
            <label>{t("metric.hr_max")} (bpm)<input type="number" min={30} max={240} value={f.hr_max} onChange={set("hr_max")} /></label>
          </div>
        </>
      )}
      {!fromShot && msg && <p className="hint">{msg}</p>}
      <button className="primary">{fromShot ? t("shot.confirm") : t("common.save")}</button>
    </form>
  );
}

function ImportCsv() {
  const { me, t } = useApp();
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [mapped, setMapped] = useState<Record<string, string>>({});
  const [skipped, setSkipped] = useState(0);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const units = me.user.units;

  async function read(file: File) {
    setMsg("");
    const r = parseSessionCsv(await file.text(), { dayFirst: me.user.date_format !== "MM/DD/YYYY" });
    setRows(r.rows);
    setMapped(r.mapped);
    setSkipped(r.skipped);
    if (r.rows.length === 0) setMsg(t("import.none"));
  }
  async function save() {
    if (!rows?.length) return;
    setBusy(true);
    try {
      const r = await api.send("POST", "/api/sessions/bulk", { sessions: rows.map((x) => ({ ...x, source: "statsports" })) });
      setMsg(t("import.done", { n: r.imported, d: r.duplicates }));
      setRows(null);
    } catch {
      setMsg(t("error.invalid_input"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack">
      <h3>📥 {t("import.title")}</h3>
      <p className="muted small">{t("import.intro")}</p>
      <label className="file">
        📄 {t("import.choose")}
        <input type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      </label>
      {rows && rows.length > 0 && (
        <>
          <p className="small">
            {t("import.found", { n: rows.length })}
            {skipped > 0 && ` ${t("import.skipped", { n: skipped })}`}
          </p>
          <p className="muted small">{t("import.columns")}: {Object.keys(mapped).map((k) => t(`metric.${k}`)).join(", ")}</p>
          <div className="table-wrap">
            <table className="regions">
              <thead>
                <tr><th>{t("data.date")}</th><th>{t("data.type")}</th><th>min</th><th>{t("metric.distance_m")}</th><th>{t("metric.sprints")}</th><th>{t("metric.max_speed_kmh")}</th></tr>
              </thead>
              <tbody>
                {rows.slice(0, 20).map((r, i) => (
                  <tr key={i}>
                    <td>{formatDate(r.date, me.user.date_format)}</td>
                    <td>{t(`session.${r.type}`)}</td>
                    <td>{r.duration_min}</td>
                    <td>{formatMetric("distance_m", r.distance_m, units)}</td>
                    <td>{r.sprints ?? "—"}</td>
                    <td>{formatMetric("max_speed_kmh", r.max_speed_kmh, units)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="primary" onClick={save} disabled={busy}>{t("import.confirm", { n: rows.length })}</button>
        </>
      )}
      {msg && <p className="hint">{msg}</p>}
      <hr />
      <a className="button-link" href="/api/sessions/export.csv" download>⬇️ {t("export.csv")}</a>
      <p className="muted small">{t("export.intro")}</p>
    </section>
  );
}

const REGIONS = ["left_arm", "right_arm", "left_leg", "right_leg", "trunk"] as const;
type RegionVals = Record<string, { fat_kg: number | null; lean_kg: number | null }>;

function DexaForm() {
  const { me, t } = useApp();
  const units = me.user.units;
  const w = units === "imperial" ? "lb" : "kg";
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("");
  const [f, setF] = useState({ scan_date: "", scanner: "", clinic: "", total_mass: "", fat_mass: "", lean_mass: "", bone_mass: "", body_fat_pct: "", vat_g: "" });
  const [regions, setRegions] = useState<RegionVals>({});
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const show = (kg: number | null | undefined) => (kg == null ? "" : String(fromKg(kg, units)));

  async function extract(pdf: File) {
    setFile(pdf);
    setStatus(t("dexa.reading"));
    const form = new FormData();
    form.append("pdf", pdf);
    try {
      const r = await api.upload<{ extracted: any; reason?: string }>("/api/dexa/extract", form);
      const x = r.extracted;
      if (!x) {
        setStatus(t(r.reason === "ai_disabled" ? "dexa.manual_needed_demo" : "dexa.manual_needed"));
        return;
      }
      setF({
        scan_date: x.scan_date ?? "",
        scanner: x.scanner ?? "",
        clinic: x.clinic ?? "",
        total_mass: show(x.total_mass_kg),
        fat_mass: show(x.fat_mass_kg),
        lean_mass: show(x.lean_mass_kg),
        bone_mass: show(x.bone_mass_kg),
        body_fat_pct: x.body_fat_pct?.toString() ?? "",
        vat_g: x.vat_g?.toString() ?? "",
      });
      setRegions(x.regions ?? {});
      setStatus(t("dexa.check_values"));
    } catch {
      setStatus(t("dexa.manual_needed"));
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const kg = (v: string) => (num(v) == null ? null : toKg(num(v)!, units));
    const data = {
      scan_date: f.scan_date,
      scanner: f.scanner || null,
      clinic: f.clinic || null,
      total_mass_kg: kg(f.total_mass),
      fat_mass_kg: kg(f.fat_mass),
      lean_mass_kg: kg(f.lean_mass),
      bone_mass_kg: kg(f.bone_mass),
      body_fat_pct: num(f.body_fat_pct),
      vat_g: num(f.vat_g),
      regions,
    };
    const form = new FormData();
    form.append("data", JSON.stringify(data));
    if (file) form.append("pdf", file);
    try {
      await api.upload("/api/dexa", form);
      setStatus(t("common.saved"));
    } catch {
      setStatus(t("error.invalid_input"));
    }
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h3>{t("dexa.title")}</h3>
      <label className="file">
        📄 {file ? file.name : t("dexa.upload")}
        <input type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && extract(e.target.files[0])} />
      </label>
      {status && <p className="hint">{status}</p>}
      <div className="grid2">
        <label>{t("dexa.scan_date")}<input type="date" required value={f.scan_date} onChange={set("scan_date")} /></label>
        <label>{t("dexa.body_fat_pct")} (%)<input inputMode="decimal" value={f.body_fat_pct} onChange={set("body_fat_pct")} /></label>
        <label>{t("dexa.total_mass")} ({w})<input inputMode="decimal" value={f.total_mass} onChange={set("total_mass")} /></label>
        <label>{t("dexa.lean_mass")} ({w})<input inputMode="decimal" value={f.lean_mass} onChange={set("lean_mass")} /></label>
        <label>{t("dexa.fat_mass")} ({w})<input inputMode="decimal" value={f.fat_mass} onChange={set("fat_mass")} /></label>
        <label>{t("dexa.bone_mass")} ({w})<input inputMode="decimal" value={f.bone_mass} onChange={set("bone_mass")} /></label>
        <label>{t("dexa.vat")} (g)<input inputMode="decimal" value={f.vat_g} onChange={set("vat_g")} /></label>
        <label>{t("dexa.scanner")}<input value={f.scanner} onChange={set("scanner")} /></label>
        <label>{t("dexa.clinic")}<input value={f.clinic} onChange={set("clinic")} /></label>
      </div>
      {Object.keys(regions).length > 0 && (
        <table className="regions">
          <thead><tr><th></th><th>{t("dexa.lean_mass")}</th><th>{t("dexa.fat_mass")}</th></tr></thead>
          <tbody>
            {REGIONS.filter((r) => regions[r]).map((r) => (
              <tr key={r}><td>{t(`region.${r}`)}</td><td>{show(regions[r].lean_kg)} {w}</td><td>{show(regions[r].fat_kg)} {w}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <button className="primary">{t("dexa.save")}</button>
    </form>
  );
}
