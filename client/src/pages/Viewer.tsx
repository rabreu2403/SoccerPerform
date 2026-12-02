import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../context";
import { Today } from "./Today";

export function Viewer() {
  const { t } = useApp();
  const [players, setPlayers] = useState<any[] | null>(null);
  const [open, setOpen] = useState<any | null>(null);

  useEffect(() => {
    api.get("/api/shared-players").then((r) => setPlayers(r.players));
  }, []);

  if (open)
    return (
      <div>
        <button className="link back" onClick={() => setOpen(null)}>‹ {t("viewer.back")}</button>
        <Today playerId={open.id} title={open.name} />
      </div>
    );
  return (
    <div className="page">
      <section className="card">
        <h3>👥 {t("viewer.title")}</h3>
        {players === null && <p className="muted">…</p>}
        {players?.length === 0 && <p className="muted">{t("viewer.none")}</p>}
        {players?.map((p) => (
          <button key={p.id} className="player-row" onClick={() => setOpen(p)}>
            <b>{p.name}</b>
            <span className="muted small">{[p.position, p.club].filter(Boolean).join(" · ")}</span>
          </button>
        ))}
      </section>
    </div>
  );
}
