// Claude API calls: meal photo estimate and DEXA PDF extraction.
// Without ANTHROPIC_API_KEY the app still runs: meals get a clearly marked demo
// estimate and DEXA falls back to manual entry.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { FoodItem } from "../shared/nutrition";

export interface MealEstimate {
  items: FoodItem[];
  source: "ai" | "demo";
}
export interface DexaExtract {
  scan_date: string | null;
  scanner: string | null;
  clinic: string | null;
  total_mass_kg: number | null;
  fat_mass_kg: number | null;
  lean_mass_kg: number | null;
  bone_mass_kg: number | null;
  body_fat_pct: number | null;
  vat_g: number | null;
  regions: Record<string, { fat_kg: number | null; lean_kg: number | null }>;
}
export interface SessionExtract {
  date: string | null;
  type: "game" | "practice" | null;
  duration_min: number | null;
  distance_m: number | null;
  hsr_m: number | null;
  sprint_distance_m: number | null;
  sprints: number | null;
  accelerations: number | null;
  decelerations: number | null;
  max_speed_kmh: number | null;
  hml_distance_m: number | null;
  dsl: number | null;
  hr_avg: number | null;
  hr_max: number | null;
}
export interface AskInput {
  data: unknown;
  question: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  language: string;
  viewerRole: string;
  units: string;
}
export interface AiService {
  enabled: boolean;
  ask(input: AskInput): Promise<string>;
  readSessionScreenshots(images: Array<{ data: Buffer; mediaType: string }>): Promise<SessionExtract | null>;
  /** For each image: does it show a STATSports app screen with session data? Null when AI is off. */
  classifyScreens(images: Array<{ data: Buffer; mediaType: string }>): Promise<boolean[] | null>;
  estimateMeal(image: Buffer, mediaType: string, language: string): Promise<MealEstimate>;
  extractDexa(pdf: Buffer): Promise<DexaExtract | null>;
}

const LANG_NAME: Record<string, string> = { pt: "Brazilian Portuguese", en: "English", es: "Spanish" };

const MealSchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      grams: z.number(),
      kcal: z.number(),
      carbs_g: z.number(),
      protein_g: z.number(),
      fat_g: z.number(),
    }),
  ),
});

const Region = z.object({ fat_kg: z.number().nullable(), lean_kg: z.number().nullable() });
const DexaSchema = z.object({
  scan_date: z.string().nullable(),
  scanner: z.string().nullable(),
  clinic: z.string().nullable(),
  total_mass_kg: z.number().nullable(),
  fat_mass_kg: z.number().nullable(),
  lean_mass_kg: z.number().nullable(),
  bone_mass_kg: z.number().nullable(),
  body_fat_pct: z.number().nullable(),
  vat_g: z.number().nullable(),
  regions: z.object({
    left_arm: Region,
    right_arm: Region,
    left_leg: Region,
    right_leg: Region,
    trunk: Region,
  }),
});

const n = z.number().nullable();
const SessionShotSchema = z.object({
  is_session_summary: z.boolean(),
  date: z.string().nullable(),
  type: z.enum(["game", "practice"]).nullable(),
  duration_min: n,
  distance_m: n,
  hsr_m: n,
  sprint_distance_m: n,
  sprints: n,
  accelerations: n,
  decelerations: n,
  max_speed_kmh: n,
  hml_distance_m: n,
  dsl: n,
  hr_avg: n,
  hr_max: n,
});

const ClassifySchema = z.object({
  images: z.array(z.object({ index: z.number(), is_statsports_session: z.boolean() })),
});

const DEMO_ITEMS: Record<string, FoodItem[]> = {
  pt: [
    { name: "Arroz branco", grams: 150, kcal: 195, carbs_g: 42, protein_g: 4, fat_g: 0.4 },
    { name: "Feijão carioca", grams: 100, kcal: 76, carbs_g: 13.6, protein_g: 4.8, fat_g: 0.5 },
    { name: "Peito de frango grelhado", grams: 120, kcal: 198, carbs_g: 0, protein_g: 37, fat_g: 4.3 },
    { name: "Salada verde", grams: 60, kcal: 12, carbs_g: 2, protein_g: 0.8, fat_g: 0.1 },
  ],
  en: [
    { name: "White rice", grams: 150, kcal: 195, carbs_g: 42, protein_g: 4, fat_g: 0.4 },
    { name: "Pinto beans", grams: 100, kcal: 76, carbs_g: 13.6, protein_g: 4.8, fat_g: 0.5 },
    { name: "Grilled chicken breast", grams: 120, kcal: 198, carbs_g: 0, protein_g: 37, fat_g: 4.3 },
    { name: "Green salad", grams: 60, kcal: 12, carbs_g: 2, protein_g: 0.8, fat_g: 0.1 },
  ],
  es: [
    { name: "Arroz blanco", grams: 150, kcal: 195, carbs_g: 42, protein_g: 4, fat_g: 0.4 },
    { name: "Frijoles pintos", grams: 100, kcal: 76, carbs_g: 13.6, protein_g: 4.8, fat_g: 0.5 },
    { name: "Pechuga de pollo a la plancha", grams: 120, kcal: 198, carbs_g: 0, protein_g: 37, fat_g: 4.3 },
    { name: "Ensalada verde", grams: 60, kcal: 12, carbs_g: 2, protein_g: 0.8, fat_g: 0.1 },
  ],
};

export function demoAi(): AiService {
  return {
    enabled: false,
    async estimateMeal(_img, _type, language) {
      return { items: DEMO_ITEMS[language] ?? DEMO_ITEMS.pt, source: "demo" };
    },
    async extractDexa() {
      return null;
    },
    async ask() {
      return "";
    },
    async readSessionScreenshots() {
      return null;
    },
    async classifyScreens() {
      return null;
    },
  };
}

export function claudeAi(apiKey: string, model = process.env.ANTHROPIC_MODEL || "claude-opus-5-5"): AiService {
  const client = new Anthropic({ apiKey });
  // On a safety decline the API retries on a fallback model in the same call.
  const fallback = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

  return {
    enabled: true,
    async estimateMeal(image, mediaType, language) {
      const res = await client.beta.messages.parse({
        model,
        max_tokens: 4000,
        output_config: { effort: "low", format: betaZodOutputFormat(MealSchema) },
        ...fallback,
        system:
          "You are a sports nutrition assistant for youth soccer players. Identify each food on the plate in the photo, " +
          "estimate the portion in grams, and give calories and macros for that portion, using standard food tables " +
          "(USDA FoodData Central, TACO for Brazilian dishes). Be realistic about portion sizes. " +
          "If the photo shows no food, return an empty items list.",
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: mediaType as "image/jpeg", data: image.toString("base64") } },
              { type: "text", text: `Write food names in ${LANG_NAME[language] ?? "English"}.` },
            ],
          },
        ],
      });
      if (res.stop_reason === "refusal" || !res.parsed_output) return { items: [], source: "ai" };
      return { items: res.parsed_output.items, source: "ai" };
    },
    async extractDexa(pdf) {
      const res = await client.beta.messages.parse({
        model,
        max_tokens: 4000,
        output_config: { effort: "low", format: betaZodOutputFormat(DexaSchema) },
        ...fallback,
        system:
          "Extract body composition values from this DEXA scan report. Convert all masses to kilograms " +
          "(visceral fat stays in grams). Dates as YYYY-MM-DD. Use null for any value not in the report; never guess.",
        messages: [
          {
            role: "user",
            content: [
              { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf.toString("base64") } },
              { type: "text", text: "Extract the DEXA values." },
            ],
          },
        ],
      });
      if (res.stop_reason === "refusal" || !res.parsed_output) return null;
      return res.parsed_output;
    },
    async readSessionScreenshots(images) {
      const res = await client.beta.messages.parse({
        model,
        max_tokens: 4000,
        output_config: { effort: "low", format: betaZodOutputFormat(SessionShotSchema) },
        ...fallback,
        system:
          "You read screenshots of a GPS sports tracker app (usually STATSports Apex / Sonra) showing ONE training session or match. " +
          "Several screenshots may show different screens of the same session: combine them. Read only values that are visible; " +
          "use null for anything not shown, never guess. Convert to these units: distances in meters (km x 1000, miles x 1609.344, " +
          "yards x 0.9144), speed in km/h (m/s x 3.6, mph x 1.609344), duration in minutes (hh:mm:ss to minutes). " +
          "hsr_m is High Speed Running distance; sprint_distance_m is sprint distance; hml_distance_m is HML distance; " +
          "dsl is Dynamic Stress Load; accelerations/decelerations are counts. Date as YYYY-MM-DD if shown. " +
          "type is game for a match, practice for training, null if unclear. " +
          "Set is_session_summary to false if the images are not a sports session screen.",
        messages: [
          {
            role: "user",
            content: [
              ...images.map((img) => ({
                type: "image" as const,
                source: { type: "base64" as const, media_type: img.mediaType as "image/jpeg", data: img.data.toString("base64") },
              })),
              { type: "text" as const, text: "Extract the session metrics." },
            ],
          },
        ],
      });
      const out = res.parsed_output;
      if (res.stop_reason === "refusal" || !out || !out.is_session_summary) return null;
      const { is_session_summary: _ok, ...fields } = out;
      return fields;
    },
    async classifyScreens(images) {
      const res = await client.beta.messages.parse({
        model,
        max_tokens: 2000,
        output_config: { effort: "low", format: betaZodOutputFormat(ClassifySchema) },
        ...fallback,
        system:
          "You sort phone screenshots and screen-recording frames. For each numbered image, answer whether it shows a " +
          "STATSports app screen (Apex / Academy / Sonra player app) with training or match data, such as distance, " +
          "speed, sprints, high speed running, accelerations, heart rate, session summary or charts. Login screens, " +
          "menus without numbers, other apps, photos and blurred transition frames are false.",
        messages: [
          {
            role: "user",
            content: [
              ...images.flatMap((img, i) => [
                { type: "text" as const, text: `Image ${i}:` },
                {
                  type: "image" as const,
                  source: { type: "base64" as const, media_type: img.mediaType as "image/jpeg", data: img.data.toString("base64") },
                },
              ]),
              { type: "text" as const, text: `Classify all ${images.length} images.` },
            ],
          },
        ],
      });
      const out = res.parsed_output;
      if (res.stop_reason === "refusal" || !out) return images.map(() => false);
      return images.map((_, i) => out.images.find((x) => x.index === i)?.is_statsports_session ?? false);
    },
    async ask({ data, question, history, language, viewerRole, units }) {
      const res = await client.beta.messages.create({
        model,
        max_tokens: 4000,
        output_config: { effort: "low" },
        ...fallback,
        system:
          "You are the SportPerform assistant. You explain a youth athlete's performance, training load, recovery, " +
          "nutrition, hydration and body composition data in plain, encouraging language. " +
          `The person asking is a ${viewerRole.replace("_", " ")}. Always answer in ${LANG_NAME[language] ?? "English"}, ` +
          `using ${units} units for display (data is stored in metric). ` +
          "Use only the JSON data provided; if something is not in it, say it is not available or not shared with this person. " +
          "Trends compare the last 7 days with the previous 4 weeks of the same athlete. ACWR above 1.5 means a load spike. " +
          "You give suggestions, never medical diagnoses; for pain or unusual signs, recommend seeing a health professional. " +
          "Keep answers under 150 words unless asked for detail.",
        messages: [
          { role: "user", content: `Athlete data (JSON):\n${JSON.stringify(data)}` },
          { role: "assistant", content: "Understood. What would you like to know?" },
          ...history.map((m) => ({ role: m.role, content: m.text })),
          { role: "user", content: question },
        ],
      });
      if (res.stop_reason === "refusal") return "";
      return res.content
        .filter((b): b is Extract<typeof b, { type: "text" }> => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
    },
  };
}

export function aiFromEnv(): AiService {
  const key = process.env.ANTHROPIC_API_KEY;
  return key ? claudeAi(key) : demoAi();
}
