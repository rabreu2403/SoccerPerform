import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../context";
import { formatDate, formatDistance, formatShortDistance, formatSpeed, type Units } from "../../../shared/units";
import type { Trend } from "../../../shared/metrics";

export function formatMetric(key: string, v: number | null | undefined, units: Units): string {
  if (v == null) return "—";
  if (key === "distance_m") return formatDistance(v, units);
  if (key === "hsr_m" || key === "sprint_distance_m" || key === "hml_distance_m") return formatShortDistance(v, units);
  if (key === "max_speed_kmh") return formatSpeed(v, units);
  return String(Math.round(v * 10) / 10);
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 120;
  const hgt = 36;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * w, hgt - 4 - ((p - min) / span) * (hgt - 8)]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lx, ly] = xy[xy.length - 1];
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${hgt}`} width={w} height={hgt} aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="3" fill="currentColor" />
    </svg>
  );
}

const ARROW: Record<string, string> = { improving: "▲", declining: "▼", stable: "■", not_enough_data: "·" };

export function Trends({ playerId }: { playerId: number }) {
  const { me, t } = useApp();
  const [perf, setPerf] = useState<any>(undefined);

  useEffect(() => {
    api.get(`/api/players/${playerId}/overview`).then((o) => setPerf(o.performance ?? null), () => setPerf(null));
  }, [playerId]);

  if (perf === undefined) return <p className="muted center">…</p>;
  if (perf === null) return <p className="muted center">{t("trends.not_shared")}</p>;
  const trends: Trend[] = perf.trends ?? [];

  return (
    <div className="page">
      <section className={`card risk ${perf.risk ?? "none"}`}>
        <h3>⚖️ {t("trends.load")}</h3>
        <div className="stats">
          <div><b>{perf.load_basis === "distance" ? formatMetric("distance_m", perf.load_7d, me.user.units) : perf.load_7d}</b><span>{t(perf.load_basis === "distance" ? "today.load_7d_distance" : "today.load_7d")}</span></div>
          <div><b>{perf.acwr ?? "—"}</b><span>{t("today.acwr")}</span></div>
          <div><b>{perf.sessions_28d}</b><span>{t("today.sessions_28d")}</span></div>
        </div>
        <p className="small">{t(`risk.${perf.risk ?? "none"}`)}</p>
      </section>

      <section className="card">
        <h3>📈 {t("trends.title")}</h3>
        <p className="muted small">{t("trends.intro")}</p>
        {trends.map((tr) => (
          <div key={tr.metric} className={`trend ${tr.status}`}>
            <div className="trend-main">
              <b>{t(`metric.${tr.metric}`)}</b>
              <span className="small">
                {formatMetric(tr.metric, tr.recent, me.user.units)}
                <span className="muted"> · {t("trends.baseline")} {formatMetric(tr.metric, tr.baseline, me.user.units)}</span>
              </span>
              <span className="trend-status">
                {ARROW[tr.status]} {t(`trend.${tr.status}`)}
                {tr.change_pct != null && ` (${tr.change_pct > 0 ? "+" : ""}${tr.change_pct}%)`}
              </span>
            </div>
            <Sparkline points={tr.series.map((p) => p.value)} />
          </div>
        ))}
        {trends[0]?.series.length > 0 && (
          <p className="muted small">
            {t("trends.since", { date: formatDate(trends[0].series[0].date, me.user.date_format) })}
          </p>
        )}
      </section>
      <Assistant playerId={playerId} />
    </div>
  );
}

export function Assistant({ playerId }: { playerId: number }) {
  const { me, t } = useApp();
  const [history, setHistory] = useState<Array<{ role: "user" | "assistant"; text: string }>>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const isSelf = me.user.id === playerId;
  const suggestions = isSelf ? ["ask.s1", "ask.s2", "ask.s3"] : ["ask.v1", "ask.v2", "ask.v3"];

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    setBusy(true);
    setNote("");
    try {
      const r = await api.send("POST", `/api/players/${playerId}/ask`, { question, history });
      if (r.answer == null) setNote(t("ask.disabled"));
      else {
        setHistory([...history, { role: "user", text: question }, { role: "assistant", text: r.answer || t("ask.no_answer") }]);
        setQ("");
      }
    } catch {
      setNote(t("error.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack">
      <h3>🤖 {t("ask.title")}</h3>
      <p className="muted small">{t(isSelf ? "ask.intro_self" : "ask.intro_viewer")}</p>
      {history.map((m, i) => (
        <div key={i} className={`row ${m.role === "user" ? "player" : "app"}`}>
          <div className={`bubble ${m.role === "user" ? "player" : "app"}`}>{m.text}</div>
        </div>
      ))}
      {history.length === 0 && (
        <div className="chips">
          {suggestions.map((k) => (
            <button key={k} type="button" className="chip-btn" onClick={() => ask(t(k))} disabled={busy}>
              {t(k)}
            </button>
          ))}
        </div>
      )}
      {note && <p className="hint">{note}</p>}
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ask.placeholder")} disabled={busy} />
        <button className="primary" disabled={busy || !q.trim()}>{busy ? "…" : t("chat.send")}</button>
      </form>
    </section>
  );
}
