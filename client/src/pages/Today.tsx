import { useEffect, useState } from "react";
import { api, dayQuery } from "../api";
import { useApp } from "../context";
import { formatDate, formatDistance, formatSpeed, formatVolume, formatBodyWeight, formatTime } from "../../../shared/units";
import { dailyTips } from "../../../shared/tips";

function Bar({ label, value, goal, unit }: { label: string; value: number; goal: number; unit: string }) {
  const pct = goal > 0 ? Math.min(100, Math.round((value / goal) * 100)) : 0;
  return (
    <div className="bar">
      <div className="bar-label">
        <span>{label}</span>
        <span>
          <b>{value}</b> / {goal} {unit}
        </span>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Today({ playerId, title }: { playerId: number; title?: string }) {
  const { me, t } = useApp();
  const { units, date_format, language } = me.user;
  const [day, setDay] = useState(() => new Date());
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState(false);
  const isSelf = me.user.id === playerId;

  useEffect(() => {
    setError(false);
    api.get(`/api/players/${playerId}/overview?${dayQuery(day)}`).then(setData, () => setError(true));
  }, [playerId, day]);

  const shift = (n: number) => setDay(new Date(+day + n * 86400000));
  const isToday = new Date().toDateString() === day.toDateString();

  if (error) return <p className="error center">{t("error.error")}</p>;
  if (!data) return <p className="muted center">…</p>;
  const { hydration, nutrition, performance, body, notes } = data;
  const tips = isSelf ? dailyTips(data, isToday ? new Date() : null) : [];

  return (
    <div className="page">
      {title && <h2>{title}</h2>}
      <div className="day-nav">
        <button onClick={() => shift(-1)}>‹</button>
        <span>{isToday ? t("today.today") : formatDate(day, date_format)}</span>
        <button onClick={() => shift(1)} disabled={isToday}>›</button>
      </div>

      {tips.length > 0 && (
        <section className="card tips">
          <h3>💡 {t("today.tips")}</h3>
          <ul>
            {tips.map((k) => (
              <li key={k}>{t(`tip.${k}`)}</li>
            ))}
          </ul>
        </section>
      )}

      {hydration && (
        <section className="card">
          <h3>💧 {t("cat.hydration")}</h3>
          <Bar label={t("today.water")} value={Math.round(units === "imperial" ? hydration.total_ml / 29.5735 : hydration.total_ml)} goal={Math.round(units === "imperial" ? hydration.goal_ml / 29.5735 : hydration.goal_ml)} unit={units === "imperial" ? "fl oz" : "ml"} />
          {hydration.entries?.length > 0 && (
            <p className="muted small">
              {hydration.entries.map((e: any) => `${formatTime(e.at, language)} ${formatVolume(e.volume_ml, units)}`).join(" · ")}
            </p>
          )}
        </section>
      )}

      {nutrition && (
        <section className="card">
          <h3>🍽️ {t("cat.nutrition")}</h3>
          <Bar label={t("macro.kcal")} value={nutrition.totals.kcal} goal={nutrition.goals.kcal} unit="kcal" />
          <Bar label={t("macro.protein")} value={Math.round(nutrition.totals.protein_g)} goal={nutrition.goals.protein_g} unit="g" />
          <Bar label={t("macro.carbs")} value={Math.round(nutrition.totals.carbs_g)} goal={nutrition.goals.carbs_g} unit="g" />
          <Bar label={t("macro.fat")} value={Math.round(nutrition.totals.fat_g)} goal={nutrition.goals.fat_g} unit="g" />
          <p className="muted small">{t("today.meals_confirmed", { n: nutrition.meal_count })}</p>
          {nutrition.meals?.map((m: any) => (
            <div key={m.id} className="meal-line">
              {m.has_photo && <img src={`/api/meals/${m.id}/photo`} alt="" />}
              <div>
                <b>{formatTime(m.at, language)}</b> · {m.kcal} kcal
                <div className="muted small">{m.items.map((i: any) => i.name).join(", ")}</div>
              </div>
            </div>
          ))}
        </section>
      )}

      {performance && (
        <section className="card">
          <h3>🏃 {t("cat.performance")}</h3>
          <div className="stats">
            <div><b>{performance.sessions_28d}</b><span>{t("today.sessions_28d")}</span></div>
            <div><b>{performance.load_basis === "distance" ? formatDistance(performance.load_7d, units) : performance.load_7d}</b><span>{t(performance.load_basis === "distance" ? "today.load_7d_distance" : "today.load_7d")}</span></div>
            <div className={performance.risk === "high" ? "warn" : ""}><b>{performance.acwr ?? "—"}</b><span>{t("today.acwr")}</span></div>
          </div>
          {performance.risk && performance.risk !== "ok" && <p className="small">{t(`risk.${performance.risk}`)}</p>}
          {performance.sessions?.slice(0, 8).map((s: any) => (
            <div key={s.id} className="session-line">
              <span>{formatDate(s.date, date_format)} · {t(`session.${s.type}`)} · {s.duration_min} min{s.rpe ? ` · RPE ${s.rpe}` : ""}</span>
              <span className="muted small">
                {[s.distance_m && formatDistance(s.distance_m, units), s.max_speed_kmh && formatSpeed(s.max_speed_kmh, units), s.sprints != null && `${s.sprints} sprints`].filter(Boolean).join(" · ")}
              </span>
            </div>
          ))}
        </section>
      )}

      {body && (
        <section className="card">
          <h3>🧬 {t("cat.body")}</h3>
          {body.scans.length === 0 ? (
            <p className="muted">{t("today.no_dexa")}</p>
          ) : (
            <div className="stats">
              <div><b>{body.scans[0].body_fat_pct ?? "—"}%</b><span>{t("dexa.body_fat_pct")}</span></div>
              <div><b>{body.scans[0].lean_mass_kg != null ? formatBodyWeight(body.scans[0].lean_mass_kg, units) : "—"}</b><span>{t("dexa.lean_mass")}</span></div>
              <div><b>{formatDate(body.scans[0].scan_date, date_format)}</b><span>{t("dexa.scan_date")}</span></div>
            </div>
          )}
        </section>
      )}

      {notes && isSelf && notes.length > 0 && (
        <section className="card">
          <h3>📝 {t("cat.notes")}</h3>
          {notes.slice(0, 5).map((n: any) => (
            <p key={n.id} className="note-line">
              <span className="muted small">{formatDate(n.at, date_format)}</span> {n.text}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
