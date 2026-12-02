import { useState } from "react";
import { api } from "../api";
import { useApp } from "../context";
import { KM_PER_MILE, toKg, fromKg } from "../../../shared/units";

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

export function Data() {
  const { t } = useApp();
  const [tab, setTab] = useState<"session" | "dexa">("session");
  return (
    <div className="page">
      <div className="seg wide">
        <button className={tab === "session" ? "on" : ""} onClick={() => setTab("session")}>🏃 {t("data.sessions")}</button>
        <button className={tab === "dexa" ? "on" : ""} onClick={() => setTab("dexa")}>🧬 DEXA</button>
      </div>
      {tab === "session" ? <SessionForm /> : <DexaForm />}
    </div>
  );
}

function SessionForm() {
  const { me, t } = useApp();
  const imperial = me.user.units === "imperial";
  const empty = { date: new Date().toISOString().slice(0, 10), type: "practice", duration_min: "", rpe: "", distance: "", hsr: "", sprints: "", accelerations: "", decelerations: "", max_speed: "" };
  const [f, setF] = useState(empty);
  const [gps, setGps] = useState(false);
  const [msg, setMsg] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const dist = num(f.distance);
    const hsr = num(f.hsr);
    const speed = num(f.max_speed);
    try {
      await api.send("POST", "/api/sessions", {
        date: f.date,
        type: f.type,
        duration_min: Number(f.duration_min),
        rpe: num(f.rpe),
        source: gps ? "statsports" : "manual",
        distance_m: dist == null ? null : imperial ? dist * KM_PER_MILE * 1000 : dist * 1000,
        hsr_m: hsr == null ? null : imperial ? hsr * KM_PER_MILE * 1000 : hsr,
        sprints: num(f.sprints),
        accelerations: num(f.accelerations),
        decelerations: num(f.decelerations),
        max_speed_kmh: speed == null ? null : imperial ? speed * KM_PER_MILE : speed,
      });
      setF(empty);
      setMsg(t("common.saved"));
    } catch {
      setMsg(t("error.invalid_input"));
    }
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h3>{t("data.new_session")}</h3>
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
            <label>{t("data.hsr")} ({imperial ? "mi" : "m"})<input inputMode="decimal" value={f.hsr} onChange={set("hsr")} /></label>
            <label>{t("data.sprints")}<input type="number" min={0} value={f.sprints} onChange={set("sprints")} /></label>
            <label>{t("data.max_speed")} ({imperial ? "mph" : "km/h"})<input inputMode="decimal" value={f.max_speed} onChange={set("max_speed")} /></label>
            <label>{t("data.accelerations")}<input type="number" min={0} value={f.accelerations} onChange={set("accelerations")} /></label>
            <label>{t("data.decelerations")}<input type="number" min={0} value={f.decelerations} onChange={set("decelerations")} /></label>
          </div>
        </>
      )}
      {msg && <p className="hint">{msg}</p>}
      <button className="primary">{t("common.save")}</button>
    </form>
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
