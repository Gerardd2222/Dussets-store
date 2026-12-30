import type { VisitStep } from "@/server/domain/geo";

const KEY = "ds_visit_day";

export function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    return "";
  }
}

/** Avisa un paso de la visita, una sola vez al día por navegador. Solo viaja la zona horaria. */
export function countStep(step: VisitStep): void {
  if (navigator.webdriver && !(window as { __dsCountTest?: boolean }).__dsCountTest) return;
  const day = new Date().toISOString().slice(0, 10);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day: string; steps: string[] } | null;
    const steps = saved?.day === day ? saved.steps : [];
    if (steps.includes(step)) return;
    localStorage.setItem(KEY, JSON.stringify({ day, steps: [...steps, step] }));
  } catch {
    return; // Sin almacenamiento no se puede evitar contar dos veces: mejor no contar.
  }
  void fetch("/api/visit", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step, tz: timeZone() }) }).catch(() => {});
}
