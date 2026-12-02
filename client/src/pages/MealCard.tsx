import { useState } from "react";
import { api } from "../api";
import { useApp } from "../context";
import { scaleItem, totals, SIZE_FACTORS, type FoodItem, type Size } from "../../../shared/nutrition";
import { foodStepGrams, formatFoodWeight, G_PER_OZ } from "../../../shared/units";

export interface Meal {
  id: number;
  at: string;
  items: FoodItem[];
  kcal: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  source: "ai" | "demo" | "manual";
  confirmed: boolean;
  has_photo: boolean;
}

function sizeOf(item: FoodItem): Size {
  const base = item.base_grams || item.grams;
  const f = item.grams / base;
  return f < 0.85 ? "S" : f > 1.15 ? "L" : "M";
}

export function MealCard({ meal, onChange }: { meal: Meal; onChange: () => void }) {
  const { me, t } = useApp();
  const { units, portion_mode } = me.user;
  const [editing, setEditing] = useState(!meal.confirmed);
  const [items, setItems] = useState<FoodItem[]>(meal.items);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", grams: "", kcal: "", carbs_g: "", protein_g: "", fat_g: "" });
  const [busy, setBusy] = useState(false);
  const step = foodStepGrams(units);
  const tot = totals(items);

  const update = (i: number, it: FoodItem) => setItems(items.map((x, j) => (j === i ? it : x)));
  const remove = (i: number) => setItems(items.filter((_, j) => j !== i));

  function addItem() {
    const n = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
    const gramsIn = n(draft.grams);
    const grams = units === "imperial" ? gramsIn * G_PER_OZ : gramsIn;
    if (!draft.name.trim() || grams <= 0) return;
    setItems([...items, { name: draft.name.trim(), grams: Math.round(grams), kcal: n(draft.kcal), carbs_g: n(draft.carbs_g), protein_g: n(draft.protein_g), fat_g: n(draft.fat_g) }]);
    setDraft({ name: "", grams: "", kcal: "", carbs_g: "", protein_g: "", fat_g: "" });
    setAdding(false);
  }

  async function confirm() {
    setBusy(true);
    try {
      await api.send("PATCH", `/api/meals/${meal.id}`, { items });
      await api.send("POST", `/api/meals/${meal.id}/confirm`);
      setEditing(false);
      onChange();
    } finally {
      setBusy(false);
    }
  }
  async function discard() {
    if (!window.confirm(t("meal.discard_confirm"))) return;
    await api.send("DELETE", `/api/meals/${meal.id}`);
    onChange();
  }

  return (
    <div className={`meal-card ${meal.confirmed && !editing ? "done" : ""}`}>
      {meal.has_photo && <img src={`/api/meals/${meal.id}/photo`} alt="" loading="lazy" />}
      <div className="meal-body">
        <div className="meal-head">
          <strong>{meal.confirmed && !editing ? `✅ ${t("meal.confirmed")}` : t("meal.check")}</strong>
          {meal.source === "demo" && <span className="badge">{t("meal.demo")}</span>}
        </div>
        {items.length === 0 && <p className="muted">{t("meal.no_items")}</p>}
        <ul className="items">
          {items.map((it, i) => (
            <li key={i}>
              <div className="item-name">
                <span>{it.name}</span>
                <small>
                  {formatFoodWeight(it.grams, units)} · {it.kcal} kcal
                </small>
              </div>
              {editing &&
                (portion_mode === "size" ? (
                  <div className="seg">
                    {(Object.keys(SIZE_FACTORS) as Size[]).map((s) => (
                      <button key={s} className={sizeOf(it) === s ? "on" : ""} onClick={() => update(i, scaleItem(it, (it.base_grams || it.grams) * SIZE_FACTORS[s]))}>
                        {t(`size.${s}`)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="stepper">
                    <button onClick={() => update(i, scaleItem(it, it.grams - step))} aria-label="-">−</button>
                    <button onClick={() => update(i, scaleItem(it, it.grams + step))} aria-label="+">+</button>
                  </div>
                ))}
              {editing && (
                <button className="icon small" onClick={() => remove(i)} aria-label={t("meal.remove")}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
        {editing && adding && (
          <div className="add-item">
            <input placeholder={t("meal.food_name")} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <div className="grid3">
              <input inputMode="decimal" placeholder={units === "imperial" ? "oz" : "g"} value={draft.grams} onChange={(e) => setDraft({ ...draft, grams: e.target.value })} />
              <input inputMode="decimal" placeholder="kcal" value={draft.kcal} onChange={(e) => setDraft({ ...draft, kcal: e.target.value })} />
              <input inputMode="decimal" placeholder={t("macro.carbs") + " g"} value={draft.carbs_g} onChange={(e) => setDraft({ ...draft, carbs_g: e.target.value })} />
              <input inputMode="decimal" placeholder={t("macro.protein") + " g"} value={draft.protein_g} onChange={(e) => setDraft({ ...draft, protein_g: e.target.value })} />
              <input inputMode="decimal" placeholder={t("macro.fat") + " g"} value={draft.fat_g} onChange={(e) => setDraft({ ...draft, fat_g: e.target.value })} />
              <button className="primary" onClick={addItem}>{t("common.add")}</button>
            </div>
          </div>
        )}
        <div className="totals">
          <span><b>{tot.kcal}</b> kcal</span>
          <span><b>{tot.carbs_g}</b> g {t("macro.carbs")}</span>
          <span><b>{tot.protein_g}</b> g {t("macro.protein")}</span>
          <span><b>{tot.fat_g}</b> g {t("macro.fat")}</span>
        </div>
        {editing ? (
          <div className="actions">
            {!adding && <button onClick={() => setAdding(true)}>+ {t("meal.add_item")}</button>}
            {!meal.confirmed && <button className="danger" onClick={discard}>{t("meal.discard")}</button>}
            <button className="primary" onClick={confirm} disabled={busy || items.length === 0}>
              {t("meal.confirm")}
            </button>
          </div>
        ) : (
          <div className="actions">
            <button className="link" onClick={() => setEditing(true)}>{t("meal.correct")}</button>
          </div>
        )}
        {editing && <p className="hint">{t("meal.estimate_note")}</p>}
      </div>
    </div>
  );
}
