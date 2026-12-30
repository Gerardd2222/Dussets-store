// País aproximado de una visita a partir de la zona horaria del navegador («America/Mexico_City» → MX).
// No usa la IP ni guarda nada de la persona. Módulo puro.

let zones: Map<string, string> | null = null;

const canonical = (tz: string): string | null => {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

function build(): Map<string, string> {
  const out = new Map<string, string>();
  const names = new Intl.DisplayNames("es", { type: "region", fallback: "none" });
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const cc = String.fromCharCode(a, b);
      if (!names.of(cc)) continue;
      const l = new Intl.Locale(`und-${cc}`) as Intl.Locale & { timeZones?: string[]; getTimeZones?: () => string[] };
      for (const tz of l.getTimeZones?.() ?? l.timeZones ?? []) {
        const key = canonical(tz);
        if (key && !out.has(key)) out.set(key, cc);
      }
    }
  }
  return out;
}

/** Código de país de dos letras, o "ZZ" si no se puede saber. */
export function countryOfTimeZone(tz: string | null | undefined): string {
  if (!tz || tz.length > 64) return "ZZ";
  const key = canonical(tz);
  return (key && (zones ??= build()).get(key)) || "ZZ";
}

export function countryName(cc: string): string {
  return cc === "ZZ" ? "Sin identificar" : (new Intl.DisplayNames("es", { type: "region" }).of(cc) ?? cc);
}

export const VISIT_STEPS = ["visit", "checkout", "help"] as const;
export type VisitStep = (typeof VISIT_STEPS)[number];
/** Día (AAAA-MM-DD en Colombia) → país → cuántas personas dieron cada paso. */
export type VisitLog = Record<string, Record<string, Partial<Record<VisitStep, number>>>>;

export interface VisitRow { country: string; name: string; visit: number; checkout: number; help: number; orders: number; paid: number }

/** Junta visitas y pedidos por país desde un día dado (incluido), de más a menos visitas. */
export function visitRows(log: VisitLog, orders: ReadonlyArray<{ country: string; day: string; paid: boolean }>, from: string): VisitRow[] {
  const rows = new Map<string, VisitRow>();
  const row = (cc: string) => {
    let r = rows.get(cc);
    if (!r) rows.set(cc, (r = { country: cc, name: countryName(cc), visit: 0, checkout: 0, help: 0, orders: 0, paid: 0 }));
    return r;
  };
  for (const [day, countries] of Object.entries(log)) {
    if (day < from) continue;
    for (const [cc, steps] of Object.entries(countries)) for (const s of VISIT_STEPS) row(cc)[s] += steps[s] ?? 0;
  }
  for (const o of orders) {
    if (o.day < from) continue;
    row(o.country).orders++;
    if (o.paid) row(o.country).paid++;
  }
  return [...rows.values()].sort((a, b) => b.visit - a.visit || b.orders - a.orders || a.name.localeCompare(b.name, "es"));
}
