import { useRef, useState } from "react";
import { api, shrinkImage } from "../api";
import { useApp } from "../context";

/** One screenshot or video frame the player may send to the AI. */
interface Candidate {
  blob: Blob;
  url: string;
  selected: boolean;
}

const RECENT_MS = 5 * 60 * 1000;
const MAX_CANDIDATES = 16;
const MAX_SEND = 8;

/** Small grayscale fingerprint to drop near-identical video frames. */
function fingerprint(ctx: CanvasRenderingContext2D, w: number, h: number): number[] {
  const small = document.createElement("canvas");
  small.width = 16;
  small.height = 32;
  const sctx = small.getContext("2d")!;
  sctx.drawImage(ctx.canvas, 0, 0, w, h, 0, 0, 16, 32);
  const d = sctx.getImageData(0, 0, 16, 32).data;
  const out: number[] = [];
  for (let i = 0; i < d.length; i += 4) out.push((d[i] + d[i + 1] + d[i + 2]) / 3);
  return out;
}
const diff = (a: number[], b: number[]) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

/** Pulls distinct frames (about one per second) from a screen recording. */
export async function framesFromVideo(file: Blob, onProgress?: (pct: number) => void): Promise<Blob[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  await new Promise<void>((res, rej) => {
    video.onloadeddata = () => res();
    video.onerror = () => rej(new Error("video"));
  });
  // Recordings made in the browser (webm) report an unknown length until you seek to the end.
  if (!Number.isFinite(video.duration)) {
    video.currentTime = 1e9;
    await new Promise<void>((res) => (video.onseeked = () => res()));
  }
  const duration = Math.min(Number.isFinite(video.duration) ? video.duration : 0, 180);
  const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const frames: Blob[] = [];
  let last: number[] | null = null;
  const step = duration > 60 ? 1.5 : 1;
  for (let t = 0.3; t < duration && frames.length < MAX_CANDIDATES; t += step) {
    video.currentTime = t;
    await new Promise<void>((res) => (video.onseeked = () => res()));
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const fp = fingerprint(ctx, canvas.width, canvas.height);
    if (!last || diff(fp, last) > 6) {
      frames.push(await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), "image/jpeg", 0.85)));
      last = fp;
    }
    onProgress?.(Math.round((t / duration) * 100));
  }
  URL.revokeObjectURL(url);
  return frames;
}

/**
 * Two ways in: recent screenshots from the gallery, or a screen recording.
 * The AI preselects the STATSports screens; the player confirms or discards each one.
 */
export function ScreenImport({ onRead, onMessage }: { onRead: (extracted: any) => void; onMessage: (msg: string) => void }) {
  const { t } = useApp();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  // Only desktop browsers can record the screen from a web page. Phones (Android Chrome, iPhone Safari) can't.
  const canRecordHere = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== "undefined" &&
    !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  async function classify(blobs: Blob[], note = "") {
    candidates.forEach((c) => URL.revokeObjectURL(c.url));
    const list = blobs.slice(0, MAX_CANDIDATES);
    setStatus(t("shot.sorting"));
    let flags: boolean[] | null = null;
    let reason = "";
    try {
      const form = new FormData();
      for (const b of list) form.append("shots", await shrinkImage(b as File, 640), "thumb.jpg");
      const r = await api.upload<{ statsports: boolean[] | null; reason?: string }>("/api/sessions/screenshot/classify", form);
      flags = r.statsports;
      reason = r.reason ?? "";
    } catch {
      reason = "ai_failed";
    }
    const next = list.map((blob, i) => ({ blob, url: URL.createObjectURL(blob), selected: flags ? flags[i] : true }));
    setCandidates(next);
    const n = next.filter((c) => c.selected).length;
    setStatus(
      [note, flags ? t("shot.sorted", { n, total: next.length }) : t(reason === "ai_disabled" ? "shot.sort_off" : "shot.sort_failed")]
        .filter(Boolean)
        .join(" "),
    );
  }

  async function pickRecent(files: FileList) {
    setBusy(true);
    onMessage("");
    try {
      const all = Array.from(files).filter((f) => f.type.startsWith("image/"));
      const now = Date.now();
      const recent = all.filter((f) => now - f.lastModified <= RECENT_MS);
      // iOS often reports the pick time instead of the capture time; then every file looks recent.
      const useRecent = recent.length > 0 && recent.length < all.length;
      const chosen = (useRecent ? recent : all).sort((a, b) => b.lastModified - a.lastModified);
      await classify(chosen, useRecent ? t("shot.recent_only", { n: chosen.length }) : "");
    } finally {
      setBusy(false);
    }
  }

  async function pickVideo(file: Blob) {
    setBusy(true);
    onMessage("");
    try {
      setStatus(t("shot.extracting", { pct: 0 }));
      const frames = await framesFromVideo(file, (pct) => setStatus(t("shot.extracting", { pct })));
      if (!frames.length) {
        setStatus(t("shot.no_frames"));
        return;
      }
      await classify(frames);
    } catch {
      setStatus(t("shot.video_failed"));
    } finally {
      setBusy(false);
    }
  }

  /** Desktop only: record a screen, window or tab, then read its frames like an uploaded video. */
  async function recordHere() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setRecording(false);
        pickVideo(new Blob(chunks, { type: rec.mimeType || "video/webm" }));
      };
      stream.getVideoTracks()[0].addEventListener("ended", () => rec.state !== "inactive" && rec.stop());
      recorder.current = rec;
      rec.start(1000);
      setRecording(true);
    } catch {
      setStatus(t("shot.record_denied"));
    }
  }

  async function read() {
    const chosen = candidates.filter((c) => c.selected).slice(0, MAX_SEND);
    if (!chosen.length) return;
    setBusy(true);
    setStatus(t("shot.reading"));
    try {
      const form = new FormData();
      for (const c of chosen) form.append("shots", await shrinkImage(c.blob as File, 1600), "shot.jpg");
      const r = await api.upload<{ extracted: any; reason?: string }>("/api/sessions/screenshot", form);
      if (!r.extracted) {
        setStatus(t(r.reason === "ai_disabled" ? "shot.disabled" : r.reason === "not_a_session" ? "shot.not_session" : "shot.failed"));
        return;
      }
      candidates.forEach((c) => URL.revokeObjectURL(c.url));
      setCandidates([]);
      setStatus("");
      onRead(r.extracted);
    } catch {
      setStatus(t("shot.failed"));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (i: number) => setCandidates(candidates.map((c, j) => (j === i ? { ...c, selected: !c.selected } : c)));
  const selectedCount = candidates.filter((c) => c.selected).length;

  return (
    <div className="screen-import stack">
      <div className="grid2">
        <label className="file">
          🖼️ {t("shot.recent")}
          <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => e.target.files && pickRecent(e.target.files)} />
        </label>
        <button type="button" className={`file ${guide ? "on" : ""}`} disabled={busy} onClick={() => setGuide(!guide)} aria-expanded={guide}>
          🎥 {t("shot.video")}
        </button>
      </div>
      {guide && (
        <div className="card stack rec-guide">
          <ol>
            <li>{t("shot.rec_step1")}</li>
            <li>{t("shot.rec_step2")}</li>
            <li>{t("shot.rec_step3")}</li>
          </ol>
          <label className="file primary">
            📂 {t("shot.rec_pick")}
            {/* No "capture" attribute: this opens the gallery/files, not the camera. */}
            <input
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/3gpp,video/x-matroska,.mp4,.mov,.webm,.3gp,.mkv"
              hidden
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) pickVideo(f);
              }}
            />
          </label>
          <p className="hint">{t("shot.rec_camera_tip")}</p>
          {canRecordHere && (
            <button type="button" className={recording ? "danger" : ""} disabled={busy} onClick={recordHere}>
              {recording ? `⏹ ${t("shot.rec_stop")}` : `⏺ ${t("shot.rec_here")}`}
            </button>
          )}
        </div>
      )}
      <p className="hint">{t("shot.hint2")}</p>
      {status && <p className="notice">{status}</p>}
      {candidates.length > 0 && (
        <>
          <div className="thumbs">
            {candidates.map((c, i) => (
              <button type="button" key={c.url} className={`thumb ${c.selected ? "on" : ""}`} onClick={() => toggle(i)} aria-pressed={c.selected}>
                <img src={c.url} alt="" />
                <span className="tick">{c.selected ? "✓" : "✕"}</span>
              </button>
            ))}
          </div>
          <p className="hint">{t("shot.toggle_hint")}</p>
          {selectedCount > MAX_SEND && <p className="hint">{t("shot.too_many", { n: MAX_SEND })}</p>}
          <div className="actions">
            <button type="button" onClick={() => { candidates.forEach((c) => URL.revokeObjectURL(c.url)); setCandidates([]); setStatus(""); }}>
              {t("common.cancel")}
            </button>
            <button type="button" className="primary" disabled={busy || selectedCount === 0} onClick={read}>
              {t("shot.read_n", { n: Math.min(selectedCount, MAX_SEND) })}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
