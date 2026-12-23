import "server-only";
import { z } from "zod";
import { audit, mutateDb, type Db } from "./store.ts";
import { buildCustomer, crmTotals, followUps, type CrmNote } from "./domain/crm.ts";
import { overallStatus } from "./domain/lifecycle.ts";
import { levelFor } from "./domain/ledger.ts";
import { isMember } from "./domain/perks.ts";
import { completedOrdersOf } from "./robuxStore.ts";
import { commerceEnabled } from "./errors.ts";
import { DEFAULT_FINANCE } from "./domain/finance.ts";

// CRM de /admin → Clientes. Solo lo ven las cuentas de administración.

export const crmNoteSchema = z.object({
  userId: z.string().min(3).max(80),
  note: z.string().trim().max(2000),
  tags: z.array(z.string().trim().min(1).max(30)).max(12),
});

export async function updateCustomerNote(input: z.infer<typeof crmNoteSchema>, actor: string) {
  return mutateDb((db) => {
    if (!db.users.some((u) => u.id === input.userId)) throw new Error("Cliente no encontrado");
    db.crm ??= {};
    const tags = [...new Set(input.tags)];
    if (!input.note && !tags.length) delete db.crm[input.userId];
    else db.crm[input.userId] = { note: input.note, tags, updatedAt: new Date().toISOString(), by: actor } satisfies CrmNote;
    audit(db, actor, "crm.note", `${input.userId}: ${tags.join(", ") || "sin etiquetas"}`);
  });
}

export function crmData(db: Db, now = new Date()) {
  const includeDemo = !commerceEnabled();
  const usdCop = (db.settings.finance ?? DEFAULT_FINANCE).usdCop;
  const customers = db.users
    .filter((u) => u.role === "customer" || db.orders.some((o) => o.userId === u.id))
    .map((u) => ({
      ...buildCustomer(
        {
          id: u.id,
          email: u.email,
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
          })),
        db.conversations
          .filter((c) => c.userId === u.id)
          .map((c) => ({ id: c.id, status: c.status, updatedAt: c.updatedAt, messages: c.messages.slice(-12).map((m) => ({ role: m.role, text: m.text, at: m.at })) })),
        db.crm?.[u.id],
        { now, usdCop, includeDemo },
      ),
      blocked: u.blocked?.reason ?? null,
    }))
    .sort((a, b) => b.spentCop - a.spentCop || (b.lastPurchaseAt ?? b.createdAt).localeCompare(a.lastPurchaseAt ?? a.createdAt));
  return { customers, totals: crmTotals(customers), follow: followUps(customers), includeDemo };
}
