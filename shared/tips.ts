// Simple rule-based tips for the day. The AI weekly report comes in a later version.
export function dailyTips(o: any, now: Date | null): string[] {
  const tips: string[] = [];
  const h = o.hydration;
  if (h && now && now.getHours() >= 14 && h.total_ml < h.goal_ml * 0.5) tips.push("water_behind");
  const n = o.nutrition;
  if (n && now && now.getHours() >= 18 && n.totals.protein_g < n.goals.protein_g * 0.6) tips.push("protein_low");
  if (n && n.meal_count === 0 && now && now.getHours() >= 12) tips.push("log_meals");
  const p = o.performance;
  if (p?.acwr != null && p.acwr > 1.5) tips.push("load_spike");
  if (p?.acwr != null && p.acwr < 0.8 && p.sessions_28d >= 4) tips.push("load_low");
  if (Array.isArray(o.notes) && o.notes.slice(0, 3).some((x: any) => String(x.tags).includes("pain"))) tips.push("pain_seek_help");
  return tips;
}
