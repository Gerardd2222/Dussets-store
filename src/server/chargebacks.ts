import "server-only";
import { contactEmail } from "./guests.ts";
import { z } from "zod";
import { audit, mutateDb, newId, readDb, type Db, type Order } from "./store.ts";
import { DomainError } from "./errors.ts";
import { overallStatus } from "./domain/lifecycle.ts";

// Contracargos: el equipo los registra cuando llega el aviso de la pasarela (dLocal Go avisa por correo).

export const chargebackSchema = z.object({ code: z.string().min(3).max(40), note: z.string().trim().min(5).max(500) });
export const chargebackResultSchema = z.object({ code: z.string().min(3).max(40), result: z.enum(["won", "lost"]) });
export const blockUserSchema = z.object({ userId: z.string().min(3).max(80), blocked: z.boolean(), reason: z.string().trim().max(200).optional() });

const now = () => new Date().toISOString();

/** Una cuenta bloqueada puede entrar, ver sus pedidos y escribir a soporte, pero no comprar ni pagar. */
export function assertNotBlocked(db: Db, userId: string) {
  // Un invitado no esquiva el bloqueo de la cuenta con ese correo.
  const me = db.users.find((u) => u.id === userId);
  if (me && db.users.some((u) => u.blocked && (u.id === me.id || (!!me.guest && contactEmail(u) === me.guest.email)))) {
    throw new DomainError("blocked", "Tu cuenta no puede hacer compras por ahora. Escríbenos a soporte para revisarlo.", 403);
  }
}

/** Cuentas de Roblox que recibieron un pedido con contracargo (sin contar los que ganó la tienda). */
export function chargebackRecipients(db: Db): Set<number> {
  return new Set(
    db.orders.filter((o) => o.chargeback && o.chargeback.status !== "won").flatMap((o) => o.lines.filter((l) => l.kind !== "membership").map((l) => l.recipient.userId)),
  );
}

/** Anula el cashback, la XP y la comisión de referido de un pedido. El saldo que usó el cliente no se devuelve. */
function voidRewards(db: Db, o: Order) {
  for (const e of db.ledger.filter((x) => x.orderId === o.id && ["cashback", "xp", "referral"].includes(x.kind) && x.status !== "void")) {
    if (e.status === "pending") {
      e.status = "void";
      continue;
    }
    const uniqueKey = `reversal:${e.id}`;
    if (db.ledger.some((x) => x.uniqueKey === uniqueKey)) continue;
    db.ledger.push({ id: newId("le_"), userId: e.userId, unit: e.unit, kind: "reversal", amount: -e.amount, status: "available", orderId: o.id, reversalOf: e.id, uniqueKey, createdAt: now(), note: `Reverso de ${e.kind} por contracargo de ${o.code}` });
  }
}

export async function markChargeback(actor: string, input: z.infer<typeof chargebackSchema>) {
  return mutateDb((db) => {
    const o = db.orders.find((x) => x.code === input.code);
    if (!o) throw new DomainError("not_found", "Pedido no encontrado.", 404);
    if (o.payment !== "paid") throw new DomainError("payment", "Solo un pedido pagado puede tener un contracargo.", 409);
    if (o.chargeback) throw new DomainError("chargeback", "Este pedido ya tiene un contracargo registrado.", 409);
    const t = now();
    o.chargeback = { at: t, by: actor, note: input.note, status: "open" };
    o.updatedAt = t;
    // Sin la nota: el historial lo ve el cliente.
    o.history.push({ at: t, area: "payment", status: "chargeback", actor: "admin" });
    voidRewards(db, o);
    const u = db.users.find((x) => x.id === o.userId);
    if (u && !u.blocked) u.blocked = { at: t, by: actor, reason: `Contracargo en ${o.code}` };
    audit(db, actor, "chargeback.open", `${o.code}: ${input.note}`);
    return { status: "open" as const };
  });
}

/** Resultado de la disputa. La cuenta sigue bloqueada hasta que el equipo la desbloquee. */
export async function resolveChargeback(actor: string, input: z.infer<typeof chargebackResultSchema>) {
  return mutateDb((db) => {
    const o = db.orders.find((x) => x.code === input.code);
    if (!o?.chargeback) throw new DomainError("not_found", "Este pedido no tiene un contracargo.", 404);
    o.chargeback.status = input.result;
    o.chargeback.resolvedAt = now();
    audit(db, actor, `chargeback.${input.result}`, o.code);
    return { status: input.result };
  });
}

export async function setUserBlocked(actor: string, input: z.infer<typeof blockUserSchema>) {
  return mutateDb((db) => {
    const u = db.users.find((x) => x.id === input.userId);
    if (!u) throw new DomainError("not_found", "Cliente no encontrado.", 404);
    u.blocked = input.blocked ? { at: now(), by: actor, reason: input.reason || "Bloqueado por el equipo" } : null;
    audit(db, actor, input.blocked ? "user.block" : "user.unblock", `${u.id}${input.reason ? `: ${input.reason}` : ""}`);
    return { blocked: input.blocked };
  });
}

/** Todo lo que sirve para responder un contracargo (o para el comprobante del cliente, sin los datos internos). */
export async function orderFile(code: string) {
  const db = await readDb();
  const o = db.orders.find((x) => x.code === code.toUpperCase());
  if (!o) return null;
  const u = db.users.find((x) => x.id === o.userId);
  const before = db.orders.filter((x) => x.userId === o.userId && x.id !== o.id && x.payment === "paid");
  const from = Date.parse(o.createdAt) - 7 * 86_400_000;
  return {
    order: o,
    status: o.cancelledAt ? ("cancelled" as const) : overallStatus(o.payment, o.lines.map((l) => l.fulfillment)),
    customer: { email: u?.deletedAt ? null : (u ? contactEmail(u) : null), username: u?.username ?? null, createdAt: u?.createdAt ?? null },
    attempts: db.attempts.filter((a) => a.orderId === o.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    previousPaid: before.length,
    messages: db.conversations
      .filter((c) => c.userId === o.userId && (!c.orderCode || c.orderCode === o.code))
      .flatMap((c) => c.messages.filter((m) => Date.parse(m.at) >= from && m.role !== "system"))
      .sort((a, b) => a.at.localeCompare(b.at))
      .slice(-60),
  };
}
export type OrderFile = NonNullable<Awaited<ReturnType<typeof orderFile>>>;
