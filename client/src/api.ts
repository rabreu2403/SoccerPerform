export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

async function handle<T>(r: Response): Promise<T> {
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (data as { error?: string }).error ?? "error");
  return data as T;
}

export const api = {
  get: <T = any>(url: string) => fetch(url, { credentials: "same-origin" }).then((r) => handle<T>(r)),
  send: <T = any>(method: string, url: string, body?: unknown) =>
    fetch(url, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then((r) => handle<T>(r)),
  upload: <T = any>(url: string, form: FormData) =>
    fetch(url, { method: "POST", credentials: "same-origin", body: form }).then((r) => handle<T>(r)),
};

/** Local-day bounds for "today" queries. */
export function dayQuery(d = new Date()) {
  const s = new Date(d);
  s.setHours(0, 0, 0, 0);
  const e = new Date(+s + 86400000);
  return `start=${encodeURIComponent(s.toISOString())}&end=${encodeURIComponent(e.toISOString())}`;
}

/** Shrinks a photo before upload (max 1280 px, JPEG). */
export async function shrinkImage(file: File, max = 1280): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}
