// Understands water logs in PT, EN and ES, metric or imperial:
// "bebi 500 ml", "2 garrafas", "I drank 16 oz", "tomé 1,5 litros", "1 copo".
import { ML_PER_FL_OZ } from "./units";

const BOTTLE_ML = 500;
const GLASS_ML = 250;
const CUP_US_ML = 240;

const WORD_NUMBERS: Record<string, number> = {
  um: 1, uma: 1, one: 1, a: 1, an: 1, un: 1, una: 1,
  dois: 2, duas: 2, two: 2, dos: 2,
  "três": 3, tres: 3, three: 3,
  quatro: 4, four: 4, cuatro: 4,
  meio: 0.5, meia: 0.5, half: 0.5, medio: 0.5, media: 0.5,
};

const NUM = String.raw`(\d+(?:[.,]\d+)?|[a-zà-ú]+)`;
const UNIT_PATTERNS: Array<{ re: RegExp; ml: (n: number) => number }> = [
  { re: new RegExp(NUM + String.raw`\s*(ml|mililitros?|milliliters?|millilitres?)\b`, "i"), ml: (n) => n },
  { re: new RegExp(NUM + String.raw`\s*(l|litros?|liters?|litres?)\b`, "i"), ml: (n) => n * 1000 },
  { re: new RegExp(NUM + String.raw`\s*(fl\.?\s*oz|oz|ounces?|on[çc]as?|onzas?)\b`, "i"), ml: (n) => n * ML_PER_FL_OZ },
  { re: new RegExp(NUM + String.raw`\s*(garrafas?|bottles?|botellas?)\b`, "i"), ml: (n) => n * BOTTLE_ML },
  { re: new RegExp(NUM + String.raw`\s*(copos?|glass(?:es)?|vasos?)\b`, "i"), ml: (n) => n * GLASS_ML },
  { re: new RegExp(NUM + String.raw`\s*(cups?|x[ií]caras?|tazas?)\b`, "i"), ml: (n) => n * CUP_US_ML },
];

function toNumber(raw: string): number | null {
  const w = raw.toLowerCase();
  if (w in WORD_NUMBERS) return WORD_NUMBERS[w];
  const n = Number(w.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Returns the volume in ml, or null if the text is not a water log. */
export function parseWater(text: string): number | null {
  const t = text.trim();
  for (const { re, ml } of UNIT_PATTERNS) {
    const m = t.match(re);
    if (!m) continue;
    const n = toNumber(m[1]);
    if (n === null || n <= 0) continue;
    const volume = Math.round(ml(n));
    if (volume > 0 && volume <= 5000) return volume;
  }
  // "bebi água" without an amount is ambiguous: the chat asks the player instead.
  return null;
}
