import { useState } from "react";
import { api, ApiError } from "../api";
import { LANGS, type Lang } from "../../../shared/i18n";
import { ROLES } from "../../../shared/sharing";

interface Props {
  t: (k: string) => string;
  lang: Lang;
  setLang: (l: Lang) => void;
  onDone: () => void;
}

export function Auth({ t, lang, setLang, onDone }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "player" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "login") await api.send("POST", "/api/auth/login", { email: form.email, password: form.password });
      else {
        const imperial = navigator.language === "en-US";
        await api.send("POST", "/api/auth/register", {
          ...form,
          language: lang,
          units: imperial ? "imperial" : "metric",
          date_format: imperial ? "MM/DD/YYYY" : "DD/MM/YYYY",
        });
      }
      onDone();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "error";
      setError(t(`error.${code}`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="langs">
          {LANGS.map((l) => (
            <button key={l} className={l === lang ? "on" : ""} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        <h1>⚽ AI Soccer Performance</h1>
        <p className="muted">{t("auth.tagline")}</p>
        <form onSubmit={submit} className="stack">
          {mode === "register" && (
            <>
              <label>
                {t("auth.name")}
                <input required value={form.name} onChange={set("name")} autoComplete="name" />
              </label>
              <label>
                {t("auth.iam")}
                <select value={form.role} onChange={set("role")}>
                  <option value="player">{t("role.player")}</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {t(`role.${r}`)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            {t("auth.email")}
            <input required type="email" value={form.email} onChange={set("email")} autoComplete="email" />
          </label>
          <label>
            {t("auth.password")}
            <input
              required
              type="password"
              minLength={mode === "register" ? 8 : undefined}
              value={form.password}
              onChange={set("password")}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </label>
          {mode === "register" && form.role !== "player" && <p className="hint">{t("auth.viewer_hint")}</p>}
          {error && <p className="error">{error}</p>}
          <button className="primary" disabled={busy}>
            {mode === "login" ? t("auth.login") : t("auth.create")}
          </button>
        </form>
        <button className="link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? t("auth.to_register") : t("auth.to_login")}
        </button>
      </div>
    </div>
  );
}
