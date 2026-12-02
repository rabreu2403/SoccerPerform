import { useEffect, useRef, useState } from "react";
import { api, shrinkImage } from "../api";
import { useApp } from "../context";
import { MealCard, type Meal } from "./MealCard";
import { formatVolume, formatTime } from "../../../shared/units";

interface Msg {
  id: number;
  at: string;
  sender: "player" | "app";
  kind: "text" | "water" | "meal" | "note";
  body: any;
}

export function Chat() {
  const { me, t } = useApp();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [meals, setMeals] = useState<Record<number, Meal>>({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const { units, language } = me.user;

  async function load() {
    const r = await api.get<{ messages: Msg[]; meals: Record<number, Meal> }>("/api/chat");
    setMessages(r.messages);
    setMeals(r.meals);
  }
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.send("POST", "/api/chat/text", { text });
      setText("");
      await load();
    } catch {
      setError(t("error.error"));
    } finally {
      setBusy(false);
    }
  }

  async function sendPhoto(file: File) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("photo", await shrinkImage(file), "meal.jpg");
      await api.upload("/api/chat/meal", form);
      await load();
    } catch {
      setError(t("chat.photo_failed"));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function render(m: Msg) {
    if (m.kind === "meal") {
      const meal = meals[m.body.meal_id];
      return meal ? <MealCard meal={meal} onChange={load} /> : null;
    }
    if (m.kind === "water")
      return <div className="bubble app">💧 {t("chat.water_logged", { amount: formatVolume(m.body.volume_ml, units) })}</div>;
    if (m.kind === "note")
      return (
        <div className="bubble app">
          📝 {t("chat.note_saved")}
          {m.body.tags?.length > 0 && <span className="tags"> {m.body.tags.map((x: string) => t(`tag.${x}`)).join(" · ")}</span>}
        </div>
      );
    return <div className={`bubble ${m.sender}`}>{m.body.text}</div>;
  }

  return (
    <div className="chat">
      <div className="messages">
        {messages.length === 0 && (
          <div className="empty">
            <p>{t("chat.welcome")}</p>
            <ul>
              <li>“{t("chat.example_water")}”</li>
              <li>📷 {t("chat.example_photo")}</li>
              <li>“{t("chat.example_note")}”</li>
            </ul>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`row ${m.sender}`}>
            {render(m)}
            <time>{formatTime(m.at, language)}</time>
          </div>
        ))}
        {busy && <div className="row app"><div className="bubble app typing">…</div></div>}
        <div ref={endRef} />
      </div>
      {!me.ai && <p className="demo-banner">{t("chat.demo_mode")}</p>}
      {error && <p className="error center">{error}</p>}
      <form className="composer" onSubmit={send}>
        <button type="button" className="icon" title={t("chat.photo")} onClick={() => fileRef.current?.click()} disabled={busy}>
          📷
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && sendPhoto(e.target.files[0])} />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("chat.placeholder")} disabled={busy} />
        <button className="primary" disabled={busy || !text.trim()}>
          {t("chat.send")}
        </button>
      </form>
    </div>
  );
}
