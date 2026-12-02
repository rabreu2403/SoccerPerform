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
