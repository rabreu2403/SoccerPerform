import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../context";
import { CATEGORIES, DEFAULT_MATRIX, ROLES, type Category, type GranteeRole, type Level } from "../../../shared/sharing";
import { formatDate, formatTime } from "../../../shared/units";

interface Grantee {
  email: string;
  role: GranteeRole;
  expires_at: string | null;
  levels: Partial<Record<Category, Level>>;
}

export function Share() {
  const { me, t } = useApp();
  const [grantees, setGrantees] = useState<Grantee[]>([]);
  const [log, setLog] = useState<any[]>([]);
  const [editing, setEditing] = useState<Grantee | null>(null);

  async function load() {
    const r = await api.get("/api/grants");
    setGrantees(r.grantees);
    setLog(r.access_log);
  }
  useEffect(() => {
    load();
  }, []);

  async function revoke(email: string) {
    if (!window.confirm(t("share.revoke_confirm", { email }))) return;
    await api.send("POST", "/api/grants/revoke", { email });
    load();
  }

  if (editing) return <GrantEditor initial={editing} onDone={() => { setEditing(null); load(); }} />;

  return (
    <div className="page">
      <section className="card">
        <h3>🔐 {t("share.title")}</h3>
        <p className="muted small">{t("share.intro")}</p>
        {grantees.length === 0 && <p className="muted">{t("share.nobody")}</p>}
        {grantees.map((g) => (
          <div key={g.email} className="grantee">
            <div>
              <b>{g.email}</b>
              <div className="muted small">
                {t(`role.${g.role}`)}
                {g.expires_at && ` · ${t("share.until")} ${formatDate(g.expires_at, me.user.date_format)}`}
              </div>
              <div className="chips">
                {CATEGORIES.filter((c) => g.levels[c]).map((c) => (
                  <span key={c} className={`chip ${g.levels[c]}`}>{t(`cat.${c}`)} · {t(`level.${g.levels[c]}`)}</span>
                ))}
              </div>
            </div>
            <div className="col">
              <button onClick={() => setEditing(g)}>{t("common.edit")}</button>
              <button className="danger" onClick={() => revoke(g.email)}>{t("share.revoke")}</button>
            </div>
          </div>
        ))}
        <button className="primary" onClick={() => setEditing({ email: "", role: "parent", expires_at: null, levels: DEFAULT_MATRIX.parent })}>
          + {t("share.invite")}
        </button>
      </section>
      <section className="card">
        <h3>👁️ {t("share.log")}</h3>
        {log.length === 0 && <p className="muted">{t("share.log_empty")}</p>}
        {log.map((l, i) => (
          <p key={i} className="small">
            <b>{l.name}</b> ({t(`role.${l.role}`)}) · {formatDate(l.at, me.user.date_format)} {formatTime(l.at, me.user.language)}
            <br />
            <span className="muted">{l.categories.split(",").map((c: string) => t(`cat.${c}`)).join(", ")}</span>
          </p>
        ))}
      </section>
    </div>
  );
}

function GrantEditor({ initial, onDone }: { initial: Grantee; onDone: () => void }) {
  const { t } = useApp();
  const isNew = !initial.email;
  const [email, setEmail] = useState(initial.email);
  const [role, setRole] = useState<GranteeRole>(initial.role);
  const [levels, setLevels] = useState<Record<Category, Level>>(
    Object.fromEntries(CATEGORIES.map((c) => [c, initial.levels[c] ?? "none"])) as Record<Category, Level>,
  );
  const [expires, setExpires] = useState(initial.expires_at ? initial.expires_at.slice(0, 10) : "");
  const [error, setError] = useState("");

  function changeRole(r: GranteeRole) {
    setRole(r);
    if (isNew) setLevels({ ...DEFAULT_MATRIX[r] });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.send("POST", "/api/grants", {
        email,
        role,
        levels,
        expires_at: expires ? new Date(expires + "T23:59:59").toISOString() : null,
      });
      onDone();
    } catch (err: any) {
      setError(t(`error.${err.code ?? "error"}`));
    }
  }

  return (
    <form className="page" onSubmit={save}>
      <section className="card stack">
        <h3>{isNew ? t("share.invite") : t("common.edit")}</h3>
        <label>{t("auth.email")}<input type="email" required value={email} disabled={!isNew} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>
          {t("share.role")}
          <select value={role} onChange={(e) => changeRole(e.target.value as GranteeRole)}>
            {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
          </select>
        </label>
        <label>{t("share.expires")}<input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
        <p className="hint">{t("share.defaults_hint")}</p>
        <table className="matrix">
          <tbody>
            {CATEGORIES.map((c) => (
              <tr key={c}>
                <td>{t(`cat.${c}`)}</td>
                <td>
                  <div className="seg">
                    {(["none", "summary", "full"] as Level[]).map((l) => (
                      <button type="button" key={l} className={levels[c] === l ? "on" : ""} onClick={() => setLevels({ ...levels, [c]: l })}>
                        {t(`level.${l}`)}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">{t("share.invite_hint")}</p>
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button type="button" onClick={onDone}>{t("common.cancel")}</button>
          <button className="primary">{t("common.save")}</button>
        </div>
      </section>
    </form>
  );
}
