import { createContext, useContext } from "react";
import { translate, type Lang } from "../../shared/i18n";
import type { DateFormat, Units } from "../../shared/units";

export interface Me {
  user: {
    id: number;
    email: string;
    name: string;
    role: string;
    language: Lang;
    units: Units;
    date_format: DateFormat;
    portion_mode: "grams" | "size";
  };
  player: null | {
    birth_date: string | null;
    position: string | null;
    club: string | null;
    height_cm: number | null;
    weight_kg: number | null;
    guardian_name: string | null;
    goal_water_ml: number;
    goal_kcal: number;
    goal_protein_g: number;
    goal_carbs_g: number;
    goal_fat_g: number;
  };
  ai: boolean;
  version: string;
}

export interface Ctx {
  me: Me;
  reload: () => Promise<void>;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

export const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => useContext(AppCtx)!;

export function makeT(lang: Lang) {
  return (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
}
