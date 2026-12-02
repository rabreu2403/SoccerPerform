import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "./api";
import { AppCtx, makeT, type Me } from "./context";
import { Auth } from "./pages/Auth";
import { Chat } from "./pages/Chat";
import { Today } from "./pages/Today";
import { Data } from "./pages/Data";
import { Share } from "./pages/Share";
import { Profile } from "./pages/Profile";
import { Viewer } from "./pages/Viewer";
import { Feedback } from "./pages/Feedback";
import { Trends } from "./pages/Trends";
import { guessLang, type Lang } from "../../shared/i18n";

type Tab = "chat" | "today" | "trends" | "data" | "share" | "profile" | "players";

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("chat");
  const [guestLang, setGuestLang] = useState<Lang>(guessLang(navigator.language));

  const reload = useCallback(async () => {
    try {
      setMe(await api.get<Me>("/api/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setMe(null);
      else throw e;
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  const lang = me?.user.language ?? guestLang;
  const t = useMemo(() => makeT(lang), [lang]);
  useEffect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
  }, [lang]);

  if (me === undefined) return <div className="splash">⚽</div>;
  if (me === null)
    return (
      <>
        <Auth t={t} lang={guestLang} setLang={setGuestLang} onDone={reload} />
        <Feedback t={t} />
      </>
    );

  const isPlayer = me.user.role === "player";
  const tabs: Array<[Tab, string, string]> = isPlayer
    ? [
        ["chat", "💬", t("nav.chat")],
        ["today", "📊", t("nav.today")],
        ["trends", "📈", t("nav.trends")],
        ["data", "🏃", t("nav.data")],
        ["share", "🔐", t("nav.share")],
        ["profile", "⚙️", t("nav.profile")],
      ]
    : [
        ["players", "👥", t("nav.players")],
        ["profile", "⚙️", t("nav.profile")],
      ];
  const current = tabs.some(([k]) => k === tab) ? tab : tabs[0][0];

  return (
    <AppCtx.Provider value={{ me, reload, t }}>
      <div className="app">
        <header className="topbar">
          <span className="brand">⚡ SportPerform</span>
          <span className="right">
            <span className="who">{me.user.name}</span>
            <Feedback t={t} page={current} inline />
          </span>
        </header>
        <main className="content">
          {current === "chat" && <Chat />}
          {current === "today" && <Today playerId={me.user.id} />}
          {current === "trends" && <Trends playerId={me.user.id} />}
          {current === "data" && <Data />}
          {current === "share" && <Share />}
          {current === "profile" && <Profile />}
          {current === "players" && <Viewer />}
        </main>
        <nav className="tabbar">
          {tabs.map(([k, icon, label]) => (
            <button key={k} className={k === current ? "on" : ""} onClick={() => setTab(k)}>
              <span className="ico">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>
    </AppCtx.Provider>
  );
}
