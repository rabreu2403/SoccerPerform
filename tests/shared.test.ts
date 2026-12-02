import { describe, expect, it } from "vitest";
import { parseWater } from "../shared/waterParser";
import { formatDate, formatVolume, formatFoodWeight, formatDistance, formatSpeed, formatHeight, toKg, fromKg } from "../shared/units";
import { scaleItem, totals } from "../shared/nutrition";
import { effectiveLevel, DEFAULT_MATRIX } from "../shared/sharing";
import { tagNote } from "../shared/noteTags";

describe("parseWater", () => {
  it.each([
    ["bebi 500 ml", 500],
    ["Bebi 500ml de água", 500],
    ["2 garrafas", 1000],
    ["tomei duas garrafas", 1000],
    ["1,5 litros", 1500],
    ["I drank 16 oz", 473],
    ["had a glass of water", 250],
    ["tomé 2 vasos de agua", 500],
    ["1 botella", 500],
    ["2 cups", 480],
  ])("%s -> %i ml", (text, ml) => {
    expect(parseWater(text)).toBe(ml);
  });
  it.each(["joelho doendo depois do treino", "bebi água", "comi 200 g de arroz", "bebi 90 litros"])("ignores %s", (text) => {
    expect(parseWater(text)).toBeNull();
  });
});

describe("units", () => {
  it("formats volumes and weights in both systems", () => {
    expect(formatVolume(500, "metric")).toBe("500 ml");
    expect(formatVolume(500, "imperial")).toBe("16.9 fl oz");
    expect(formatFoodWeight(100, "imperial")).toBe("3.5 oz");
    expect(formatDistance(10000, "metric")).toBe("10 km");
    expect(formatDistance(10000, "imperial")).toBe("6.21 mi");
    expect(formatSpeed(32, "imperial")).toBe("19.9 mph");
    expect(formatHeight(180, "imperial")).toBe(`5' 11"`);
  });
  it("round-trips body weight", () => {
    expect(fromKg(toKg(154, "imperial"), "imperial")).toBe(154);
  });
  it("formats dates per user preference", () => {
    expect(formatDate("2026-03-15", "DD/MM/YYYY")).toBe("15/03/2026");
    expect(formatDate("2026-03-15", "MM/DD/YYYY")).toBe("03/15/2026");
    expect(formatDate("2026-03-15", "YYYY-MM-DD")).toBe("2026-03-15");
  });
});

describe("nutrition", () => {
  const rice = { name: "Arroz", grams: 100, kcal: 130, carbs_g: 28, protein_g: 2.7, fat_g: 0.3 };
  it("scales an item proportionally", () => {
    expect(scaleItem(rice, 150)).toEqual({ name: "Arroz", grams: 150, kcal: 195, carbs_g: 42, protein_g: 4.1, fat_g: 0.5 });
    expect(scaleItem(rice, -5).grams).toBe(0);
  });
  it("sums totals", () => {
    expect(totals([rice, rice])).toEqual({ kcal: 260, carbs_g: 56, protein_g: 5.4, fat_g: 0.6 });
  });
});

describe("sharing", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("takes the highest active level", () => {
    const grants = [
      { category: "body", level: "summary", expires_at: null, revoked_at: null },
      { category: "body", level: "full", expires_at: null, revoked_at: null },
    ];
    expect(effectiveLevel(grants, "body", now)).toBe("full");
  });
  it("ignores revoked and expired grants", () => {
    const grants = [
      { category: "body", level: "full", expires_at: null, revoked_at: "2026-05-01" },
      { category: "body", level: "full", expires_at: "2026-05-31T00:00:00Z", revoked_at: null },
    ];
    expect(effectiveLevel(grants, "body", now)).toBe("none");
  });
  it("never shares personal notes by default", () => {
    for (const role of Object.values(DEFAULT_MATRIX)) expect(role.notes).toBe("none");
  });
});

describe("tagNote", () => {
  it("tags pain, sleep and fatigue in three languages", () => {
    expect(tagNote("joelho com dor e dormi mal")).toEqual(["pain", "sleep"]);
    expect(tagNote("very tired after practice")).toEqual(["fatigue", "training"]);
    expect(tagNote("me duele el tobillo")).toEqual(["pain"]);
  });
});

import { DICTS, translate } from "../shared/i18n";
describe("i18n", () => {
  it("has the same keys in every language", () => {
    const keys = Object.keys(DICTS.pt).sort();
    expect(Object.keys(DICTS.en).sort()).toEqual(keys);
    expect(Object.keys(DICTS.es).sort()).toEqual(keys);
  });
  it("fills variables", () => {
    expect(translate("pt", "chat.water_logged", { amount: "500 ml" })).toBe("500 ml de água registrados");
  });
});

import { assertAdditive } from "../server/db";
import { readFileSync } from "node:fs";
describe("data protection", () => {
  it("schema.sql only adds tables, columns and indexes", () => {
    expect(() => assertAdditive(readFileSync("server/schema.sql", "utf8"))).not.toThrow();
  });
  it.each([
    "DROP TABLE meals;",
    "ALTER TABLE meals DROP COLUMN photo;",
    "DELETE FROM users;",
    "TRUNCATE notes;",
    "UPDATE players SET goal_kcal = 0;",
    "ALTER TABLE users ALTER COLUMN email TYPE int;",
    "ALTER TABLE users RENAME TO people;",
  ])("refuses %s", (sql) => {
    expect(() => assertAdditive(sql)).toThrow();
  });
  it("allows additive changes", () => {
    expect(() => assertAdditive("CREATE TABLE IF NOT EXISTS x (id int); ALTER TABLE x ADD COLUMN IF NOT EXISTS y text; -- DROP in a comment")).not.toThrow();
  });
});
