// Finanzas internas de los dos socios de Dussets: Robux en cuentas de Roblox, efectivo, deudas, gastos y metas.
// Módulo puro (sin "server-only") para probarlo con node --test. Todo en pesos colombianos enteros (COP);
// los gastos en dólares o USDT se pasan a COP con el dólar fijado por Dussets.

export type PartnerId = "gerard" | "gabo";
export const PARTNERS: readonly PartnerId[] = ["gerard", "gabo"];
export type ExpenseCurrency = "COP" | "USD" | "USDT";

export interface FinancePartner {
  id: PartnerId;
  name: string;
  /** Plata que ya tiene, en COP. */
  cash: number;
  /** Meta en COP para la fecha límite. */
  goal: number;
}

export interface FinanceAccount {
  id: string;
  /** Usuario de Roblox. */
  username: string;
  owner: PartnerId;
  /** Robux disponibles hoy. */
  balance: number;
  /** Robux pendientes (ventas que Roblox aún no libera). */
  pending: number;
  /** Fecha en que llegan los pendientes (AAAA-MM-DD). */
  pendingAt: string | null;
  premium: boolean;
  /** false = la cuenta ya no recibe más Robux (solo se gasta lo que tiene). */
  receives: boolean;
  /** false = la cuenta ya no se usa: no cuenta en la proyección. */
  active?: boolean;
  /** Robux guardados en un grupo de Roblox: se pagan directo al cliente, sin el 30 % de los pases. */
  group?: boolean;
}

/** Precio de venta de 1.000 Robux por Grupo, en COP. */
export const GROUP_PER_1000 = 25_000;

export interface FinanceExpense {
  id: string;
  name: string;
  /** Monto en su moneda (17 USDT, 30000 COP, 124.56 USD). */
  amount: number;
  currency: ExpenseCurrency;
  /** monthly: se repite cada mes (el día `day`, o una vez cada 30 días si no hay día). once: una sola vez en `date`. */
  period: "monthly" | "once";
  day: number | null;
  date: string | null;
  /** Desde cuándo se cobra (AAAA-MM-DD); null = ya se está cobrando. */
  from?: string | null;
  /** Cada cuántos meses se repite un gasto mensual (1 = cada mes, 24 = cada dos años). Cuenta desde `from`. */
  everyMonths?: number;
  /** Quién lo paga: un socio o mitad y mitad. */
  payer: PartnerId | "half";
}

export interface FinanceDebt {
  id: string;
  from: PartnerId;
  to: PartnerId;
  /** COP que `from` le debe a `to`. */
  amount: number;
  note: string;
}

/** Plata que entra (+) o sale (−) del efectivo de un socio, con su nota. */
export interface CashMovement {
  id: string;
  partner: PartnerId;
  /** COP; positivo entra, negativo sale. */
  amount: number;
  note: string;
  date: string;
}

export interface FinanceSettings {
  /** Precio de venta de 1.000 Robux (lo que cobra la tienda), en COP. */
  valuePer1000: number;
  /** Parte que queda al entregar desde una cuenta personal: Roblox se queda el 30 % de cada pase (7000 = 70 %). */
  keepBps: number;
  /** Descuento de Roblox Premium al comprar pases (1000 = 10 %): esas cuentas gastan menos Robux por entrega. */
  premiumDiscountBps: number;
  /** Dólar en COP para pasar gastos en USD/USDT. */
  usdCop: number;
  /** Fecha límite de las metas (AAAA-MM-DD). */
  goalDate: string;
  partners: FinancePartner[];
  accounts: FinanceAccount[];
  expenses: FinanceExpense[];
  debts: FinanceDebt[];
  /** Historial de efectivo; el efectivo de cada socio es su saldo inicial más estos movimientos. */
  movements?: CashMovement[];
}

/** Datos que dio Dussets el 2026-12-19. Se editan desde /admin → Finanzas. */
export const DEFAULT_FINANCE: FinanceSettings = {
  valuePer1000: 27_000,
  keepBps: 7_000,
  premiumDiscountBps: 1_000,
  usdCop: 3_500,
  goalDate: "2027-01-10",
  partners: [
    { id: "gerard", name: "Gerard", cash: 0, goal: 3_500_000 },
    { id: "gabo", name: "Gabo", cash: 68_470, goal: 2_000_000 },
  ],
  accounts: [
    { id: "acc-dexx21", username: "Dexx21", owner: "gerard", balance: 156, pending: 30_000, pendingAt: "2026-12-31", premium: true, receives: true },
    { id: "acc-gabo90105", username: "gabo90105", owner: "gabo", balance: 534, pending: 4_999, pendingAt: "2026-12-19", premium: true, receives: true },
    { id: "acc-tokito", username: "TokitoXDRRA", owner: "gabo", balance: 7_714, pending: 0, pendingAt: null, premium: false, receives: false, active: true },
  ],
  expenses: [
    { id: "exp-premium-dexx21", name: "Roblox Premium · Dexx21", amount: 30_000, currency: "COP", period: "monthly", day: 12, date: null, from: null, payer: "gerard" },
    { id: "exp-premium-gabo", name: "Roblox Premium · gabo90105", amount: 30_000, currency: "COP", period: "monthly", day: 20, date: null, from: "2027-01-01", payer: "gabo" },
    { id: "exp-claude", name: "Claude Code", amount: 17, currency: "USDT", period: "monthly", day: 20, date: null, payer: "half" },
    { id: "exp-vps", name: "VPS Hostinger KVM 1 · primeros 24 meses (pagado)", amount: 124.56, currency: "USD", period: "once", day: null, date: "2026-12-17", payer: "half" },
    // Renovación según la oferta de Hostinger: 11,99 USD al mes, cobrados por 24 meses juntos.
    { id: "exp-vps-renov", name: "VPS Hostinger KVM 1 · renovación (24 × 11,99 USD)", amount: 287.76, currency: "USD", period: "monthly", day: 17, date: null, from: "2028-12-17", everyMonths: 24, payer: "half" },
  ],
  debts: [{ id: "debt-1", from: "gerard", to: "gabo", amount: 75_000, note: "Préstamo" }],
  movements: [],
};

const DAY = 86_400_000;
/** Fecha AAAA-MM-DD en hora de Colombia (UTC−5), para que "hoy" no cambie a las 7 p. m. */
export function bogotaDate(at: Date): string {
  return new Date(at.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

export const toCop = (amount: number, currency: ExpenseCurrency, usdCop: number) => Math.round(currency === "COP" ? amount : amount * usdCop);

/** Cobros de un gasto entre hoy y la fecha límite (incluidas). */
export function chargesUntil(e: FinanceExpense, today: string, until: string): string[] {
  if (e.from && e.from > today) today = e.from;
  if (until < today) return [];
  if (e.period === "once") return e.date && e.date >= today && e.date <= until ? [e.date] : [];
  if (e.day == null) {
    // Sin día fijo: una vez cada 30 días, la primera dentro del periodo.
    const n = Math.max(1, Math.ceil((daysBetween(today, until) + 1) / 30));
    return Array.from({ length: n }, (_, i) => new Date(Date.parse(`${today}T00:00:00Z`) + i * 30 * DAY).toISOString().slice(0, 10));
  }
  const every = Math.max(1, Math.floor(e.everyMonths ?? 1));
  // Con un ciclo de varios meses, los cobros cuentan desde `from`; si no, desde el mes de hoy.
  const start = every > 1 && e.from ? e.from : today;
  const out: string[] = [];
  let y = Number(start.slice(0, 4));
  let m = Number(start.slice(5, 7));
  for (let k = 0; k < 600; k++) {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const d = `${y}-${String(m).padStart(2, "0")}-${String(Math.min(e.day, last)).padStart(2, "0")}`;
    if (d > until) break;
    if (d >= today) out.push(d);
    m += every;
    while (m > 12) { m -= 12; y++; }
  }
  return out;
}

/** Próximo cobro de un gasto (aunque caiga después de la meta), o null si ya no hay más. */
export function nextCharge(e: FinanceExpense, today: string): string | null {
  const far = `${Number(today.slice(0, 4)) + 10}${today.slice(4)}`;
  return chargesUntil(e, today, far)[0] ?? null;
}

export interface PartnerSummary {
  id: PartnerId;
  name: string;
  robuxAvailable: number;
  /** Pendientes que llegan antes de la fecha límite (cuentan en la proyección). */
  robuxPending: number;
  /** Pendientes que llegan después de la fecha límite (no cuentan). */
  robuxLate: number;
  /** Valor de los Robux a precio de venta. */
  robuxGross: number;
  /** Lo que realmente queda después del 30 % de Roblox. */
  robuxNet: number;
  /** Efectivo total: saldo inicial + movimientos. */
  cash: number;
  cashBase: number;
  cashMoved: number;
  /** Positivo: le deben; negativo: debe. */
  debtsNet: number;
  expenses: number;
  expenseLines: Array<{ name: string; date: string; cop: number }>;
  projected: number;
  goal: number;
  progressPct: number;
  missing: number;
  daysLeft: number;
  perDay: number;
  /** Robux que faltaría vender (desde una cuenta personal) para llegar a la meta. */
  robuxToSell: number;
}

export function financeSummary(f: FinanceSettings, at = new Date()): { today: string; partners: PartnerSummary[] } {
  const today = bogotaDate(at);
  const until = f.goalDate;
  const daysLeft = Math.max(0, daysBetween(today, until));
  const netPerRobux = (f.valuePer1000 * f.keepBps) / 10_000 / 1_000;
  const premiumNetPerRobux = Math.min(f.valuePer1000 / 1_000, netPerRobux / (1 - (f.premiumDiscountBps ?? 0) / 10_000));
  const accountNet = (a: FinanceAccount, robux: number) => Math.round(robux * (a.group ? GROUP_PER_1000 / 1_000 : a.premium ? premiumNetPerRobux : netPerRobux));
  const partners = f.partners.map((p): PartnerSummary => {
    const mine = f.accounts.filter((a) => a.owner === p.id && a.active !== false);
    const robuxAvailable = mine.reduce((s, a) => s + Math.max(0, a.balance), 0);
    const inTime = (a: FinanceAccount) => !a.pendingAt || a.pendingAt <= until;
    const robuxPending = mine.filter(inTime).reduce((s, a) => s + Math.max(0, a.pending), 0);
    const robuxLate = mine.filter((a) => !inTime(a)).reduce((s, a) => s + Math.max(0, a.pending), 0);
    const usable = (a: FinanceAccount) => Math.max(0, a.balance) + (inTime(a) ? Math.max(0, a.pending) : 0);
    const robuxGross = Math.round(mine.reduce((s, a) => s + (usable(a) * (a.group ? GROUP_PER_1000 : f.valuePer1000)) / 1_000, 0));
    const robuxNet = mine.reduce((s, a) => s + accountNet(a, usable(a)), 0);
    // Para lo que falta se usa la mejor cuenta del socio que aún recibe Robux (con Premium rinde más).
    const bestRate = mine.some((a) => a.premium && a.receives) ? premiumNetPerRobux : netPerRobux;
    const debtsNet = f.debts.reduce((s, d) => s + (d.to === p.id ? d.amount : 0) - (d.from === p.id ? d.amount : 0), 0);
    const expenseLines = f.expenses.flatMap((e) => {
      if (e.payer !== p.id && e.payer !== "half") return [];
      const cop = toCop(e.amount, e.currency, f.usdCop);
      const share = e.payer === "half" ? Math.round(cop / 2) : cop;
      return chargesUntil(e, today, until).map((date) => ({ name: e.name, date, cop: share }));
    });
    const expenses = expenseLines.reduce((s, x) => s + x.cop, 0);
    const cashMoved = (f.movements ?? []).filter((m) => m.partner === p.id).reduce((s, m) => s + m.amount, 0);
    const cash = p.cash + cashMoved;
    const projected = cash + robuxNet + debtsNet - expenses;
    const missing = Math.max(0, p.goal - projected);
    return {
      id: p.id,
      name: p.name,
      robuxAvailable,
      robuxPending,
      robuxLate,
      robuxGross,
      robuxNet,
      cash,
      cashBase: p.cash,
      cashMoved,
      debtsNet,
      expenses,
      expenseLines: expenseLines.sort((a, b) => a.date.localeCompare(b.date)),
      projected,
      goal: p.goal,
      progressPct: p.goal > 0 ? Math.max(0, Math.min(100, Math.round((projected / p.goal) * 1000) / 10)) : 0,
      missing,
      daysLeft,
      perDay: daysLeft > 0 ? Math.ceil(missing / daysLeft) : missing,
      robuxToSell: bestRate > 0 ? Math.ceil(missing / bestRate) : 0,
    };
  });
  return { today, partners };
}

/** Deja el efectivo de un socio en `target` agregando un movimiento por la diferencia: las ventas y el historial no se tocan. */
export function adjustCash(f: FinanceSettings, partner: PartnerId, target: number, id: string, date: string): FinanceSettings {
  const movements = f.movements ?? [];
  const now = (f.partners.find((p) => p.id === partner)?.cash ?? 0) + movements.reduce((s, m) => s + (m.partner === partner ? m.amount : 0), 0);
  const amount = Math.round(target) - now;
  return amount ? { ...f, movements: [{ id, partner, amount, note: "Ajuste de efectivo", date }, ...movements] } : f;
}

export interface SaleSplitInput {
  /** Lo que pagó el cliente. */
  cop: number;
  /** A quién le llegó la plata. */
  receivedBy: PartnerId;
  /** Lo que costaron los Robux y quién los pagó. */
  cost: number;
  paidBy: PartnerId;
  /** Repartir la ganancia mitad y mitad. Si no, es toda de quien puso los Robux. */
  half: boolean;
}
export interface SaleSplit {
  /** Negativa si se vendió por menos de lo que costó. */
  profit: number;
  /** Con cuánto queda cada uno, ya descontado lo que puso. */
  share: Record<PartnerId, number>;
  /** Lo que uno tiene que pasarle al otro para quedar a mano, o null. */
  transfer: { from: PartnerId; to: PartnerId; amount: number } | null;
}
/** Reparto de una venta: quien pagó los Robux recupera su costo y la ganancia se reparte. */
export function splitSale(i: SaleSplitInput): SaleSplit {
  const profit = i.cop - i.cost;
  const other = (p: PartnerId): PartnerId => (p === "gerard" ? "gabo" : "gerard");
  const small = i.half ? Math.trunc(profit / 2) : 0;
  const share = { [i.paidBy]: profit - small, [other(i.paidBy)]: small } as Record<PartnerId, number>;
  const has = i.cop - (i.paidBy === i.receivedBy ? i.cost : 0);
  const gives = has - share[i.receivedBy];
  const to = other(i.receivedBy);
  return { profit, share, transfer: gives > 0 ? { from: i.receivedBy, to, amount: gives } : gives < 0 ? { from: to, to: i.receivedBy, amount: -gives } : null };
}
