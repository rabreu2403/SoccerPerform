// Values are always stored in metric; convert only for display/input.
export type Units = "metric" | "imperial";
export type DateFormat = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";

export const ML_PER_FL_OZ = 29.5735;
export const G_PER_OZ = 28.3495;
export const KG_PER_LB = 0.453592;
export const KM_PER_MILE = 1.609344;
export const CM_PER_INCH = 2.54;

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

export function formatVolume(ml: number, units: Units): string {
  return units === "imperial" ? `${round(ml / ML_PER_FL_OZ, 1)} fl oz` : `${Math.round(ml)} ml`;
}
export function formatFoodWeight(g: number, units: Units): string {
  return units === "imperial" ? `${round(g / G_PER_OZ, 1)} oz` : `${Math.round(g)} g`;
}
export function formatBodyWeight(kg: number, units: Units): string {
  return units === "imperial" ? `${round(kg / KG_PER_LB, 1)} lb` : `${round(kg, 1)} kg`;
}
export function formatDistance(m: number, units: Units): string {
  return units === "imperial" ? `${round(m / 1000 / KM_PER_MILE, 2)} mi` : `${round(m / 1000, 2)} km`;
}
export function formatSpeed(kmh: number, units: Units): string {
  return units === "imperial" ? `${round(kmh / KM_PER_MILE, 1)} mph` : `${round(kmh, 1)} km/h`;
}
export function formatHeight(cm: number, units: Units): string {
  if (units === "metric") return `${Math.round(cm)} cm`;
  const totalIn = Math.round(cm / CM_PER_INCH);
  return `${Math.floor(totalIn / 12)}' ${totalIn % 12}"`;
}
/** Food step for the portion adjuster: 10 g or 0.5 oz, returned in grams. */
export function foodStepGrams(units: Units): number {
  return units === "imperial" ? 0.5 * G_PER_OZ : 10;
}
export function toKg(value: number, units: Units): number {
  return units === "imperial" ? value * KG_PER_LB : value;
}
export function fromKg(kg: number, units: Units): number {
  return units === "imperial" ? round(kg / KG_PER_LB, 1) : round(kg, 1);
}

export function formatDate(iso: string | Date, fmt: DateFormat): string {
  const d = typeof iso === "string" ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso) : iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = String(d.getFullYear());
  if (fmt === "MM/DD/YYYY") return `${mm}/${dd}/${yyyy}`;
  if (fmt === "YYYY-MM-DD") return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}
export function formatTime(iso: string | Date, language: string): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toLocaleTimeString(language === "en" ? "en-US" : language === "es" ? "es-ES" : "pt-BR", {
    hour: "numeric",
    minute: "2-digit",
  });
}
/** Short distances such as high-speed running: meters or yards. */
export function formatShortDistance(m: number, units: Units): string {
  return units === "imperial" ? `${Math.round(m * 1.09361)} yd` : `${Math.round(m)} m`;
}
