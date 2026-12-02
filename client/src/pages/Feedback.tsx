import { useState } from "react";
import { api } from "../api";

export function Feedback({ t, page, inline }: { t: (k: string) => string; page?: string; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"problem" | "suggestion">("problem");
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    await api.send("POST", "/api/feedback", { kind, text, page: `${page ?? "auth"} · ${navigator.userAgent.slice(0, 120)}` });
    setSent(true);
    setText("");
  }

  return (
    <>
      <button className={inline ? "help-btn" : "fab"} onClick={() => { setOpen(true); setSent(false); }} title={t("feedback.button")}>?</button>
      {open && (
        <div className="modal" onClick={() => setOpen(false)}>
          <form className="card stack" onClick={(e) => e.stopPropagation()} onSubmit={send}>
            <h3>{t("feedback.button")}</h3>
            {sent ? (
              <p>{t("feedback.thanks")}</p>
            ) : (
              <>
                <div className="seg wide">
                  <button type="button" className={kind === "problem" ? "on" : ""} onClick={() => setKind("problem")}>🐞 {t("feedback.problem")}</button>
                  <button type="button" className={kind === "suggestion" ? "on" : ""} onClick={() => setKind("suggestion")}>💡 {t("feedback.suggestion")}</button>
                </div>
                <textarea required rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("feedback.placeholder")} />
                <button className="primary">{t("feedback.send")}</button>
              </>
            )}
            <button type="button" className="link" onClick={() => setOpen(false)}>{t("common.close")}</button>
          </form>
        </div>
      )}
    </>
  );
}
