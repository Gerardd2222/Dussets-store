import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { bogotaDate } from "./domain/finance.ts";
import { countryOfTimeZone, visitRows, type VisitLog, type VisitRow, type VisitStep } from "./domain/geo.ts";
import { commerceEnabled } from "./errors.ts";
import type { Db } from "./store.ts";

// Contador de visitas por país: solo sumas por día, sin IP, cuenta ni identificador. Va en su propio archivo
// para no reescribir la base completa en cada visita. La tienda corre en un solo proceso.
const file = () => path.join(path.dirname(path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_FILE ?? ".data/db.json")), "visits.json");
const KEEP_DAYS = 400;

let queue: Promise<unknown> = Promise.resolve();

export async function readVisits(): Promise<VisitLog> {
  try {
    return JSON.parse(await fs.readFile(file(), "utf8")) as VisitLog;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
}

export function countVisit(step: VisitStep, timeZone: string): Promise<void> {
  const run = queue.then(async () => {
    const log = await readVisits();
    const day = ((log[bogotaDate(new Date())] ??= {})[countryOfTimeZone(timeZone)] ??= {});
    day[step] = (day[step] ?? 0) + 1;
    for (const old of Object.keys(log).sort().slice(0, -KEEP_DAYS)) delete log[old];
    await fs.mkdir(path.dirname(file()), { recursive: true });
    const tmp = `${file()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(log), "utf8");
    await fs.rename(tmp, file());
  });
  queue = run.catch(() => {});
  return run;
}

/** Para /admin → Visitas: hoy, 7 y 30 días, y desde cuándo se cuenta. */
export async function visitReport(db: Db): Promise<{ since: string | null; ranges: Record<"1" | "7" | "30", VisitRow[]> }> {
  const log = await readVisits();
  const live = commerceEnabled();
  const orders = db.orders
    .filter((o) => o.client?.country && (!live || !o.demo))
    .map((o) => ({ country: o.client!.country!, day: bogotaDate(new Date(o.createdAt)), paid: o.payment === "paid" || o.payment === "refund_pending" }));
  const from = (days: number) => bogotaDate(new Date(Date.now() - (days - 1) * 86_400_000));
  return { since: Object.keys(log).sort()[0] ?? null, ranges: { "1": visitRows(log, orders, from(1)), "7": visitRows(log, orders, from(7)), "30": visitRows(log, orders, from(30)) } };
}
