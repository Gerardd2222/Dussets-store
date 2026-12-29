import "server-only";
import { externalAt } from "./services.ts";
import { contactEmail } from "./guests.ts";
import { z } from "zod";
import { audit, mutateDb, type Db } from "./store.ts";
import { buildCustomer, crmTotals, followUps, type CrmNote, type CrmOrderIn } from "./domain/crm.ts";
import type { ExternalSale } from "./externalSales.ts";
import { overallStatus } from "./domain/lifecycle.ts";
import { levelFor } from "./domain/ledger.ts";
import { isMember } from "./domain/perks.ts";
import { completedOrdersOf } from "./robuxStore.ts";
import { commerceEnabled, DomainError } from "./errors.ts";
import { DEFAULT_FINANCE } from "./domain/finance.ts";

// CRM de /admin → Clientes. Solo lo ven las cuentas de administración.

const EXT = "ext:";
const saleAt = externalAt;
const asOrder = (x: ExternalSale): CrmOrderIn => ({
  code: `Por fuera · ${x.method}`, createdAt: saleAt(x), currency: "COP", totalMinor: x.cop, payment: "paid", status: "delivered",
  demo: false, robux: x.robux, what: x.what, recipients: [x.roblox.username], externalId: x.id, external: { partner: x.partner, profit: x.split?.profit ?? null },
});

export const crmNoteSchema = z.object({
  userId: z.string().min(3).max(80),
  note: z.string().trim().max(2000),
  tags: z.array(z.string().trim().min(1).max(30)).max(12),
});

export async function updateCustomerNote(input: z.infer<typeof crmNoteSchema>, actor: string) {
  return mutateDb((db) => {
    if (!db.users.some((u) => u.id === input.userId) && !db.externalSales?.some((x) => `${EXT}${x.roblox.userId}` === input.userId)) throw new Error("Cliente no encontrado");
    db.crm ??= {};
    const tags = [...new Set(input.tags)];
    if (!input.note && !tags.length) delete db.crm[input.userId];
    else db.crm[input.userId] = { note: input.note, tags, updatedAt: new Date().toISOString(), by: actor } satisfies CrmNote;
    audit(db, actor, "crm.note", `${input.userId}: ${tags.join(", ") || "sin etiquetas"}`);
  });
}

export const priorOrdersSchema = z.object({ userId: z.string().min(3).max(80), count: z.number().int().min(0).max(100) });

/** Pedidos de antes de la página: suben el nivel del cliente sin sumar plata en Finanzas ni en sus compras. */
export async function setPriorOrders(input: z.infer<typeof priorOrdersSchema>, actor: string) {
  return mutateDb((db) => {
    const u = db.users.find((x) => x.id === input.userId);
    if (!u) throw new DomainError("not_found", "Cliente no encontrado.", 404);
    audit(db, actor, "crm.prior_orders", `${u.id}: ${u.priorOrders ?? 0} → ${input.count}`);
    if (input.count) u.priorOrders = input.count;
    else delete u.priorOrders;
  });
}

export function crmData(db: Db, now = new Date()) {
  const includeDemo = !commerceEnabled();
  const usdCop = (db.settings.finance ?? DEFAULT_FINANCE).usdCop;
  // Cada venta por fuera va al cliente de la página que ya compró para esa cuenta de Roblox o cuya reseña está unida a la venta; si no hay, a una ficha propia.
  const ownerOf = new Map<number, string>();
  for (const o of db.orders) if (o.payment === "paid" && (includeDemo || !o.demo)) for (const l of o.lines) if (l.kind !== "membership" && !ownerOf.has(l.recipient.userId)) ownerOf.set(l.recipient.userId, o.userId);
  const saleUser = new Map((db.externalSales ?? []).map((x) => [x.id, x.roblox.userId]));
  for (const r of db.reviews) {
    const robloxId = r.externalSaleId ? saleUser.get(r.externalSaleId) : undefined;
    if (robloxId && r.userId && !ownerOf.has(robloxId) && db.users.some((u) => u.id === r.userId && u.role === "customer")) ownerOf.set(robloxId, r.userId);
  }
  const outside = new Map<string, ExternalSale[]>();
  for (const x of db.externalSales ?? []) {
    const k = ownerOf.get(x.roblox.userId) ?? `${EXT}${x.roblox.userId}`;
    outside.set(k, [...(outside.get(k) ?? []), x]);
  }
  const photo = (id: number | undefined) => (id ? `/api/roblox/avatar/${id}` : null);
  const externalCustomers = [...outside].filter(([k]) => k.startsWith(EXT)).map(([k, sales]) => ({
    ...buildCustomer(
      { id: k, email: "", username: sales[0]!.roblox.username, createdAt: sales.map(saleAt).sort()[0]!, deleted: false, plus: false, level: "Por fuera" },
      sales.map(asOrder), [], db.crm?.[k], { now, usdCop, includeDemo },
    ),
    avatar: photo(sales[0]!.roblox.userId),
    external: true,
    priorOrders: 0,
    blocked: null,
  }));
  const customers = db.users
    .filter((u) => u.role === "customer" || db.orders.some((o) => o.userId === u.id))
    .map((u) => ({
      ...buildCustomer(
        {
          id: u.id,
          email: contactEmail(u),
          username: u.username ?? null,
          createdAt: u.createdAt,
          deleted: !!u.deletedAt,
          plus: isMember(u.membership),
          level: levelFor(completedOrdersOf(db, u.id), db.settings.rewards).current.name,
        },
        db.orders
          .filter((o) => o.userId === u.id)
          .map((o) => ({
            code: o.code,
            createdAt: o.createdAt,
            currency: o.currency,
            totalMinor: o.accepted.totalMinor,
            payment: o.chargeback?.status === "lost" ? "refunded" : o.payment,
            status: o.cancelledAt ? "cancelled" : overallStatus(o.payment, o.lines.map((l) => l.fulfillment)),
            demo: o.demo,
            robux: o.lines.reduce((s, l) => s + (l.robux?.net ?? 0), 0),
            what: o.lines.map((l) => (l.robux ? `${l.robux.net.toLocaleString("es-CO")} Robux` : `${l.quantity > 1 ? `${l.quantity} × ` : ""}${l.name}`)).join(", "),
            // La membresía Plus no va a una cuenta de Roblox: su "destinatario" es la cuenta de la tienda.
            recipients: o.lines.filter((l) => l.kind !== "membership").map((l) => l.recipient.username).filter(Boolean),
          } as CrmOrderIn))
          .concat((outside.get(u.id) ?? []).map(asOrder)),
        db.conversations
          .filter((c) => c.userId === u.id)
          .map((c) => ({ id: c.id, status: c.status, updatedAt: c.updatedAt, messages: c.messages.slice(-12).map((m) => ({ role: m.role, text: m.text, at: m.at })) })),
        db.crm?.[u.id],
        { now, usdCop, includeDemo },
      ),
      priorOrders: u.priorOrders ?? 0,
      blocked: u.blocked?.reason ?? null,
      avatar: photo(db.orders.find((o) => o.userId === u.id && o.payment === "paid")?.lines.find((l) => l.kind !== "membership")?.recipient.userId ?? outside.get(u.id)?.[0]?.roblox.userId),
      external: false,
    }))
    .concat(externalCustomers)
    .sort((a, b) => b.spentCop - a.spentCop || (b.lastPurchaseAt ?? b.createdAt).localeCompare(a.lastPurchaseAt ?? a.createdAt));
  return { customers, totals: crmTotals(customers), follow: followUps(customers), includeDemo };
}
