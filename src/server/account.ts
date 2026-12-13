import "server-only";
import { z } from "zod";
import { mutateDb, readDb, type User } from "./store.ts";
import { balances, levelFor } from "./domain/ledger.ts";
import { overallStatus, OVERALL_LABEL, type OverallStatus } from "./domain/lifecycle.ts";
import { isCurrencyCode } from "./domain/money.ts";
import { publicOrder, sweepExpired } from "./checkout.ts";

export async function walletFor(userId: string) {
  const db = await readDb();
  const all = balances(db.ledger, userId);
  const xp = all.find((b) => b.unit === "XP") ?? { unit: "XP" as const, available: 0, pending: 0 };
  const money = all.filter((b) => b.unit !== "XP");
  const lvl = levelFor(xp.available, db.settings.rewards);
  return {
    money,
    xp,
    level: { name: lvl.current.name, next: lvl.next?.name ?? null, nextAt: lvl.next?.minXp ?? null, progress: lvl.progress, bonusBps: lvl.current.cashbackBonusBps },
    rules: db.settings.rewards,
    movements: db.ledger
      .filter((e) => e.userId === userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((e) => ({ id: e.id, kind: e.kind, unit: e.unit, amount: e.amount, status: e.status, note: e.note ?? null, at: e.createdAt, order: db.orders.find((o) => o.id === e.orderId)?.code ?? null })),
  };
}

export async function accountSummary(user: User) {
  await sweepExpired();
  const db = await readDb();
  const orders = db.orders.filter((o) => o.userId === user.id).map((o) => publicOrder(o, db));
  const count = (s: OverallStatus[]) => orders.filter((o) => s.includes(o.status)).length;
  return {
    email: user.email,
    since: user.createdAt,
    prefs: user.prefs,
    totals: {
      orders: orders.length,
      awaitingPayment: count(["awaiting_payment", "payment_failed", "payment_expired"]),
      paid: count(["queued", "in_progress", "partially_delivered", "delivered", "requires_action"]),
      delivered: count(["delivered"]),
      requiresAction: count(["requires_action"]),
    },
    recent: orders.slice(0, 5),
    wallet: await walletFor(user.id),
  };
}

export interface Notification {
  id: string;
  kind: "payment" | "action" | "delivered" | "message";
  title: string;
  body: string;
  at: string;
  href: string;
  cta: string | null;
  unread: boolean;
}

/** Avisos derivados de datos reales: pedidos del usuario y respuestas de soporte. Nada inventado. */
export async function notificationsFor(user: User): Promise<Notification[]> {
  await sweepExpired();
  const db = await readDb();
  const seen = user.notificationsSeenAt ? Date.parse(user.notificationsSeenAt) : 0;
  const out: Notification[] = [];
  for (const o of db.orders.filter((x) => x.userId === user.id)) {
    const st = overallStatus(o.payment, o.lines.map((l) => l.fulfillment));
    const what = o.lines.length === 1 ? o.lines[0]!.name : `${o.lines.length} productos`;
    const href = `/cuenta/pedidos/${o.code}`;
    if (st === "awaiting_payment" || st === "payment_failed" || st === "payment_expired") {
      out.push({ id: `${o.code}:pay`, kind: "payment", title: what, body: `${OVERALL_LABEL[st]} · ${o.code}`, at: o.updatedAt, href, cta: "Pagar", unread: Date.parse(o.updatedAt) > seen });
    } else if (st === "requires_action") {
      out.push({ id: `${o.code}:act`, kind: "action", title: what, body: `Requiere tu acción · ${o.code}`, at: o.updatedAt, href, cta: "Revisar", unread: Date.parse(o.updatedAt) > seen });
    } else if (st === "delivered") {
      out.push({ id: `${o.code}:ok`, kind: "delivered", title: what, body: `Entregado · ${o.code}`, at: o.updatedAt, href, cta: null, unread: Date.parse(o.updatedAt) > seen });
    }
  }
  for (const c of db.conversations.filter((x) => x.userId === user.id)) {
    const last = [...c.messages].reverse().find((m) => m.role === "agent");
    if (last) out.push({ id: `${c.id}:${last.id}`, kind: "message", title: "Respuesta de soporte", body: last.text.slice(0, 90), at: last.at, href: `/ayuda?conversacion=${c.id}`, cta: null, unread: Date.parse(last.at) > seen });
  }
  return out.sort((a, b) => Number(b.kind === "payment" || b.kind === "action") - Number(a.kind === "payment" || a.kind === "action") || Date.parse(b.at) - Date.parse(a.at)).slice(0, 30);
}

export async function markNotificationsSeen(userId: string) {
  await mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (u) u.notificationsSeenAt = new Date().toISOString();
  });
}

export const prefsSchema = z.object({ currency: z.string().refine(isCurrencyCode), language: z.literal("es") });

export async function updatePrefs(userId: string, input: z.infer<typeof prefsSchema>) {
  await mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (u) u.prefs = { currency: input.currency as User["prefs"]["currency"], language: input.language };
  });
}
