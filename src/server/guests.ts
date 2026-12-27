import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { sessionSecret } from "./config.ts";
import { revokeAllIn } from "./sessions.ts";
import { audit, newId, type Db, type User } from "./store.ts";

// Compra sin registro. Cada compra de invitado vive en una cuenta temporal propia: escribir un correo NO entra a la
// cuenta que ya tenga ese correo ni revela si existe. Sus pedidos pasan a la cuenta real cuando la persona demuestra
// que el correo es suyo (código, enlace de recuperación, Google o Discord) o cuando entra desde el mismo navegador.

const STALE_MS = 3 * 86_400_000;

/** Correo real de la persona: el de contacto si es invitada. Nunca usar `email` para escribirle a un invitado. */
export const contactEmail = (u: Pick<User, "email" | "guest">): string => u.guest?.email ?? u.email;

export function createGuestIn(db: Db, email: string): User {
  // Invitados que no compraron ni escribieron: se borran a los 3 días.
  const used = new Set([...db.orders.map((o) => o.userId), ...db.conversations.map((c) => c.userId), ...db.ledger.map((l) => l.userId)]);
  const stale = new Set(db.users.filter((u) => u.guest && !used.has(u.id) && Date.now() - Date.parse(u.createdAt) > STALE_MS).map((u) => u.id));
  if (stale.size) {
    db.users = db.users.filter((u) => !stale.has(u.id));
    db.sessions = db.sessions.filter((s) => s.kind !== "user" || !stale.has(s.subject));
  }
  const id = newId("u_");
  const u: User = { id, email: `invitado-${id.slice(2)}@cuentas.invalid`, guest: { email }, createdAt: new Date().toISOString(), role: "customer", prefs: { currency: "COP", language: "es" }, notificationsSeenAt: null };
  db.users.push(u);
  return u;
}

/** Invitados que pertenecen a `u`: los de su correo (si está comprobado) y el de este navegador. */
export function guestsOf(db: Db, u: User, browserGuestId: string | null): User[] {
  if (u.guest || u.deletedAt) return [];
  return db.users.filter((g) => g.guest && !g.deletedAt && (g.id === browserGuestId || (!!u.emailVerifiedAt && g.guest.email === u.email)));
}

/** Pasa pedidos, saldo, chats y reseñas de esos invitados a la cuenta y borra las cuentas temporales. */
export function claimGuestsIn(db: Db, userId: string, browserGuestId: string | null): number {
  const u = db.users.find((x) => x.id === userId);
  if (!u) return 0;
  const ids = new Set<string>();
  for (const g of guestsOf(db, u, browserGuestId)) {
    ids.add(g.id);
    if (g.blocked) u.blocked ??= g.blocked;
    revokeAllIn(db, "user", g.id);
    if (db.crm?.[g.id]) { db.crm[u.id] ??= db.crm[g.id]!; delete db.crm[g.id]; }
  }
  if (!ids.size) return 0;
  for (const list of [db.orders, db.quotes, db.verifications, db.ledger, db.conversations, db.reviews] as Array<Array<{ userId?: string }>>) for (const x of list) if (x.userId && ids.has(x.userId)) x.userId = u.id;
  db.users = db.users.filter((x) => !ids.has(x.id));
  audit(db, "system", "user.guest_claimed", `${u.id}: ${ids.size}`);
  return ids.size;
}

// ---------- Enlace para seguir el pedido (va solo por correo) ----------

const sign = (orderId: string) => createHmac("sha256", sessionSecret()).update(`seguir-pedido:${orderId}`).digest("base64url");
export const orderLink = (base: string, o: { id: string; code: string }) => `${base}/seguir/${o.code}?t=${sign(o.id)}`;
export function validOrderToken(orderId: string, token: string): boolean {
  const a = Buffer.from(sign(orderId)), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
