export interface FoodItem {
  name: string;
  grams: number;
  kcal: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  /** The AI's original estimate, used as "M" when the player adjusts by size. */
  base_grams?: number;
}
export interface Totals {
  kcal: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Rescales an item to new grams, keeping its nutrient density. */
export function scaleItem(item: FoodItem, grams: number): FoodItem {
  const g = Math.max(0, grams);
  const f = item.grams > 0 ? g / item.grams : 0;
  return {
    ...item,
    grams: Math.round(g),
    kcal: Math.round(item.kcal * f),
    carbs_g: r1(item.carbs_g * f),
    protein_g: r1(item.protein_g * f),
    fat_g: r1(item.fat_g * f),
  };
}

export const SIZE_FACTORS = { S: 0.7, M: 1, L: 1.3 } as const;
export type Size = keyof typeof SIZE_FACTORS;

export function totals(items: FoodItem[]): Totals {
  const t = items.reduce(
    (a, i) => ({ kcal: a.kcal + i.kcal, carbs_g: a.carbs_g + i.carbs_g, protein_g: a.protein_g + i.protein_g, fat_g: a.fat_g + i.fat_g }),
    { kcal: 0, carbs_g: 0, protein_g: 0, fat_g: 0 },
  );
  return { kcal: Math.round(t.kcal), carbs_g: r1(t.carbs_g), protein_g: r1(t.protein_g), fat_g: r1(t.fat_g) };
}

export function isValidItem(i: unknown): i is FoodItem {
  if (!i || typeof i !== "object") return false;
  const o = i as Record<string, unknown>;
  return (
    typeof o.name === "string" && o.name.length > 0 && o.name.length <= 120 &&
    ["grams", "kcal", "carbs_g", "protein_g", "fat_g"].every((k) => typeof o[k] === "number" && Number.isFinite(o[k] as number) && (o[k] as number) >= 0 && (o[k] as number) < 10000)
  );
}

/** Keeps only known fields, so stored meals never carry arbitrary data. */
export function cleanItem(i: FoodItem): FoodItem {
  const out: FoodItem = { name: i.name.trim(), grams: i.grams, kcal: i.kcal, carbs_g: i.carbs_g, protein_g: i.protein_g, fat_g: i.fat_g };
  if (typeof i.base_grams === "number" && i.base_grams > 0 && i.base_grams < 10000) out.base_grams = i.base_grams;
  return out;
}
