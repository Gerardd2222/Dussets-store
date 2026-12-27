import "server-only";
import { z } from "zod";
import { audit, mutateDb, readDb, type Db, type User } from "./store.ts";
import { DomainError } from "./errors.ts";
import { normalizeCode, referralNow, REFERRAL_CODE, suggestCode } from "./domain/perks.ts";

export const REF_COOKIE = "ds_ref";

const mask = (u: User) => {
  const n = u.username ?? u.email.split("@")[0] ?? "amigo";
  return n.length <= 2 ? `${n[0] ?? "*"}***` : `${n.slice(0, 2)}***${n.slice(-1)}`;
};
const hasPaid = (db: Db, userId: string) => db.orders.some((o) => o.userId === userId && (o.payment === "paid" || o.payment === "refund_pending" || o.payment === "refunded"));

export function findReferrer(db: Db, code: string | null | undefined): User | null {
  const c = code ? normalizeCode(code) : "";
  return c ? (db.users.find((u) => u.referralCode === c) ?? null) : null;
}

/** Para quien llega con el enlace de un amigo y aún no entra: el descuento que le espera. null si el código no sirve. */
export async function inviteFor(code: string | null | undefined): Promise<{ discountBps: number } | null> {
  if (!code) return null;
  const db = await readDb();
  const r = referralNow(db.settings.referral);
  return r.enabled && r.friendDiscountBps > 0 && findReferrer(db, code) ? { discountBps: r.friendDiscountBps } : null;
}

/** Vincula a quien invitó (solo una vez, nunca a sí mismo, y antes de su primera compra). */
export function linkReferral(db: Db, user: User, code: string | null | undefined): boolean {
  if (user.referredBy) return false;
  const ref = findReferrer(db, code);
  if (!ref || ref.id === user.id || hasPaid(db, user.id)) return false;
  user.referredBy = ref.id;
  user.referredAt = new Date().toISOString();
  audit(db, user.id, "referral.link", ref.referralCode ?? "");
  return true;
}

export const createCodeSchema = z.object({ code: z.string().trim().max(24).optional() });

export async function createReferralCode(userId: string, desired?: string): Promise<string> {
  return mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (!u) throw new DomainError("auth", "Entra a tu cuenta para continuar.", 401);
    if (u.guest) throw new DomainError("guest", "Necesitas una cuenta para usar códigos de amigo. Créala con tu correo.", 403);
    const taken = (c: string) => db.users.some((x) => x.id !== userId && x.referralCode === c);
    if (desired && desired.trim()) {
      const c = normalizeCode(desired);
      if (!REFERRAL_CODE.test(c)) throw new DomainError("code", "Usa de 4 a 16 letras o números.", 422);
      if (taken(c)) throw new DomainError("code", "Ese código ya está en uso. Prueba otro.", 409);
      u.referralCode = c;
    } else if (!u.referralCode) {
      u.referralCode = suggestCode(u.username ?? u.email.split("@")[0] ?? "", taken);
    }
    audit(db, userId, "referral.code", u.referralCode!);
    return u.referralCode!;
  });
}

export const applyCodeSchema = z.object({ code: z.string().trim().min(4).max(24) });

export async function applyReferralCode(userId: string, code: string) {
  return mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (!u) throw new DomainError("auth", "Entra a tu cuenta para continuar.", 401);
    if (u.guest) throw new DomainError("guest", "Necesitas una cuenta para usar códigos de amigo. Créala con tu correo.", 403);
    if (u.referredBy) throw new DomainError("code", "Ya tienes un código de amigo aplicado.", 409);
    if (hasPaid(db, userId)) throw new DomainError("code", "El código de amigo es para la primera compra.", 409);
    const ref = findReferrer(db, code);
    if (!ref) throw new DomainError("code", "Ese código no existe. Revísalo con tu amigo.", 404);
    if (ref.id === userId) throw new DomainError("code", "No puedes usar tu propio código.", 409);
    linkReferral(db, u, code);
    return { discountBps: referralNow(db.settings.referral).friendDiscountBps };
  });
}

/** Todo lo del panel de referidos de una persona. */
export async function referralPanel(userId: string, origin: string) {
  const db = await readDb();
  const me = db.users.find((u) => u.id === userId)!;
  const rules = referralNow(db.settings.referral);
  const invited = db.users.filter((u) => u.referredBy === userId);
  const commissions = db.ledger.filter((e) => e.userId === userId && e.kind === "referral");
  const byOrder = new Map(db.orders.map((o) => [o.id, o]));
  const earnedFrom = (friendId: string) => commissions.filter((e) => byOrder.get(e.orderId ?? "")?.userId === friendId && e.status !== "void").reduce((s, e) => s + e.amount, 0);
  const sum = (st: "pending" | "available") => commissions.filter((e) => e.status === st).reduce((s, e) => s + e.amount, 0);

  // Ranking: invitados que ya compraron, por persona. Solo nombres abreviados.
  const counts = new Map<string, number>();
  for (const u of db.users) if (u.referredBy && hasPaid(db, u.id)) counts.set(u.referredBy, (counts.get(u.referredBy) ?? 0) + 1);
  const ranking = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, n], i) => ({ position: i + 1, name: mask(db.users.find((u) => u.id === id)!), buyers: n, you: id === userId }));
  const myBuyers = counts.get(userId) ?? 0;
  const myPosition = myBuyers ? [...counts.values()].filter((n) => n > myBuyers).length + 1 : null;

  const base = (process.env.PUBLIC_URL || origin).replace(/\/+$/, "");
  return {
    rules,
    code: me.referralCode ?? null,
    link: me.referralCode ? `${base}/r/${me.referralCode}` : null,
    referredBy: me.referredBy ? { name: mask(db.users.find((u) => u.id === me.referredBy)!) } : null,
    canApplyCode: !me.referredBy && !hasPaid(db, userId),
    stats: { invited: invited.length, buyers: myBuyers, pendingMinor: sum("pending"), availableMinor: sum("available"), position: myPosition },
    invited: invited
      .sort((a, b) => Date.parse(b.referredAt ?? b.createdAt) - Date.parse(a.referredAt ?? a.createdAt))
      .map((u) => ({ name: mask(u), joinedAt: u.referredAt ?? u.createdAt, purchases: db.orders.filter((o) => o.userId === u.id && o.payment === "paid").length, earnedMinor: earnedFrom(u.id) })),
    commissions: commissions
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((e) => ({ id: e.id, amountMinor: e.amount, status: e.status, at: e.createdAt, order: byOrder.get(e.orderId ?? "")?.code ?? null })),
    ranking,
  };
}
