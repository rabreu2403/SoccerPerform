import { useState } from "react";
import { api } from "../api";
import { useApp } from "../context";
import { LANGS } from "../../../shared/i18n";
import { CM_PER_INCH, fromKg, toKg, ML_PER_FL_OZ } from "../../../shared/units";

export function Profile() {
  const { me, reload, t } = useApp();
  const u = me.user;
  const p = me.player;
  const imperial = u.units === "imperial";
  const [msg, setMsg] = useState("");

  async function setPref(field: string, value: string) {
    await api.send("PATCH", "/api/me", { [field]: value });
    await reload();
  }

  const [pf, setPf] = useState(() => ({
    position: p?.position ?? "",
    club: p?.club ?? "",
    birth_date: p?.birth_date ?? "",
    guardian_name: p?.guardian_name ?? "",
    height: p?.height_cm ? String(imperial ? Math.round(p.height_cm / CM_PER_INCH) : p.height_cm) : "",
    weight: p?.weight_kg ? String(fromKg(p.weight_kg, u.units)) : "",
    goal_water: p ? String(imperial ? Math.round(p.goal_water_ml / ML_PER_FL_OZ) : p.goal_water_ml) : "",
    goal_kcal: String(p?.goal_kcal ?? ""),
    goal_protein_g: String(p?.goal_protein_g ?? ""),
    goal_carbs_g: String(p?.goal_carbs_g ?? ""),
    goal_fat_g: String(p?.goal_fat_g ?? ""),
  }));
  const set = (k: keyof typeof pf) => (e: React.ChangeEvent<HTMLInputElement>) => setPf({ ...pf, [k]: e.target.value });
  const n = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

  async function savePlayer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.send("PATCH", "/api/me/player", {
        position: pf.position || null,
        club: pf.club || null,
        birth_date: pf.birth_date || null,
        guardian_name: pf.guardian_name || null,
        height_cm: n(pf.height) == null ? null : imperial ? n(pf.height)! * CM_PER_INCH : n(pf.height),
        weight_kg: n(pf.weight) == null ? null : toKg(n(pf.weight)!, u.units),
        goal_water_ml: n(pf.goal_water) == null ? 3000 : Math.round(imperial ? n(pf.goal_water)! * ML_PER_FL_OZ : n(pf.goal_water)!),
        goal_kcal: Math.round(n(pf.goal_kcal) ?? 2800),
        goal_protein_g: Math.round(n(pf.goal_protein_g) ?? 140),
        goal_carbs_g: Math.round(n(pf.goal_carbs_g) ?? 380),
        goal_fat_g: Math.round(n(pf.goal_fat_g) ?? 80),
      });
      await reload();
      setMsg(t("common.saved"));
    } catch {
      setMsg(t("error.invalid_input"));
    }
  }

  async function logout() {
    await api.send("POST", "/api/auth/logout");
    await reload();
  }

  return (
    <div className="page">
      <section className="card stack">
        <h3>⚙️ {t("profile.prefs")}</h3>
        <p className="muted small">{u.email} · {t(`role.${u.role}`)}</p>
        <Choice label={t("profile.language")} value={u.language} options={LANGS.map((l) => [l, t(`lang.${l}`)])} onChange={(v) => setPref("language", v)} />
        <Choice label={t("profile.units")} value={u.units} options={[["metric", t("profile.metric")], ["imperial", t("profile.imperial")]]} onChange={(v) => setPref("units", v)} />
        <Choice label={t("profile.date_format")} value={u.date_format} options={[["DD/MM/YYYY", "DD/MM/YYYY"], ["MM/DD/YYYY", "MM/DD/YYYY"], ["YYYY-MM-DD", "YYYY-MM-DD"]]} onChange={(v) => setPref("date_format", v)} />
        {u.role === "player" && (
          <Choice label={t("profile.portion_mode")} value={u.portion_mode} options={[["grams", t(imperial ? "profile.by_ounces" : "profile.by_grams")], ["size", t("profile.by_size")]]} onChange={(v) => setPref("portion_mode", v)} />
        )}
      </section>

      {p && (
        <form className="card stack" onSubmit={savePlayer}>
          <h3>⚽ {t("profile.player")}</h3>
          <div className="grid2">
            <label>{t("profile.position")}<input value={pf.position} onChange={set("position")} /></label>
            <label>{t("profile.club")}<input value={pf.club} onChange={set("club")} /></label>
            <label>{t("profile.birth_date")}<input type="date" value={pf.birth_date} onChange={set("birth_date")} /></label>
            <label>{t("profile.guardian")}<input value={pf.guardian_name} onChange={set("guardian_name")} /></label>
            <label>{t("profile.height")} ({imperial ? "in" : "cm"})<input inputMode="decimal" value={pf.height} onChange={set("height")} /></label>
            <label>{t("profile.weight")} ({imperial ? "lb" : "kg"})<input inputMode="decimal" value={pf.weight} onChange={set("weight")} /></label>
          </div>
          <h4>{t("profile.goals")}</h4>
          <div className="grid2">
            <label>{t("today.water")} ({imperial ? "fl oz" : "ml"})<input inputMode="numeric" value={pf.goal_water} onChange={set("goal_water")} /></label>
            <label>kcal<input inputMode="numeric" value={pf.goal_kcal} onChange={set("goal_kcal")} /></label>
            <label>{t("macro.protein")} (g)<input inputMode="numeric" value={pf.goal_protein_g} onChange={set("goal_protein_g")} /></label>
            <label>{t("macro.carbs")} (g)<input inputMode="numeric" value={pf.goal_carbs_g} onChange={set("goal_carbs_g")} /></label>
            <label>{t("macro.fat")} (g)<input inputMode="numeric" value={pf.goal_fat_g} onChange={set("goal_fat_g")} /></label>
          </div>
          {msg && <p className="hint">{msg}</p>}
          <button className="primary">{t("common.save")}</button>
        </form>
      )}

      <button className="danger wide" onClick={logout}>{t("profile.logout")}</button>
      <p className="muted small center">v{me.version}</p>
    </div>
  );
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: string[][]; onChange: (v: string) => void }) {
  return (
    <div className="choice">
      <span>{label}</span>
      <div className="seg">
        {options.map(([v, l]) => (
          <button key={v} type="button" className={v === value ? "on" : ""} onClick={() => v !== value && onChange(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
