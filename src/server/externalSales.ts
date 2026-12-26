import "server-only";
import { z } from "zod";
import { announceExternalSale } from "./discord.ts";
import { DomainError } from "./errors.ts";
import { lookupRecipient, recipientSchema } from "./robux.ts";
import { audit, mutateDb, newId, readDb } from "./store.ts";
import { bogotaDate, DEFAULT_FINANCE } from "./domain/finance.ts";

// Ventas hechas por fuera de la página (Instagram, WhatsApp, Discord…). Las registra el equipo en /admin → Clientes.
// En un solo paso: queda la venta, el cliente con su foto de Roblox, la plata del socio y, si se indica, los Robux de la cuenta.

export interface ExternalSale {
  id: string;
  /** Fecha de la venta (AAAA-MM-DD, hora de Colombia). */
  date: string;
  at: string;
  by: string;
  roblox: { userId: number; username: string; displayName: string };
  /** Robux que recibió el cliente (0 si fue un producto). */
  robux: number;
  what: string;
  /** COP que entró. */
  cop: number;
  method: string;
  partner: "gerard" | "gabo";
  /** Movimiento de efectivo que creó esta venta. */
  movementId: string;
  /** false = no se muestra en la página ni en Discord. Sin dato (ventas anteriores a esta opción), se muestra. */
  public?: boolean;
}

export const externalSaleSchema = z.object({
  /** Lo crea el formulario: enviar dos veces no registra dos ventas. */
  key: z.string().uuid(),
  username: recipientSchema.shape.username,
  robux: z.number().int().min(0).max(1_000_000),
  delivery: z.enum(["Gamepass", "Grupo"]).default("Gamepass"),
  product: z.string().trim().max(80).default(""),
  cop: z.number().int().min(1, "Escribe cuánto pagó.").max(100_000_000),
  method: z.string().trim().min(1).max(40),
  partner: z.enum(["gerard", "gabo"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha."),
  /** Opcional: con cuántos Robux quedó la cuenta desde la que se entregó. */
  account: z.object({ id: z.string().min(1).max(40), left: z.number().int().min(0).max(100_000_000) }).nullable().optional(),
  /** Publicar la compra en la página (últimas entregas) y en el canal de compras de Discord. */
  announce: z.boolean().default(true),
});

export async function addExternalSale(input: z.infer<typeof externalSaleSchema>, actor: string) {
  if (!input.robux && !input.product) throw new DomainError("what", "Escribe cuántos Robux o qué producto vendiste.", 422);
  if (Number.isNaN(Date.parse(input.date)) || input.date > bogotaDate(new Date())) throw new DomainError("date", "La fecha no es válida o es futura.", 422);
  const id = `ext_${input.key}`;
  if ((await readDb()).externalSales?.some((x) => x.id === id)) return { id };
  const r = await lookupRecipient(input.username);
  const created = await mutateDb((db) => {
    db.externalSales ??= [];
    if (db.externalSales.some((x) => x.id === id)) return null;
    const f = (db.settings.finance ??= structuredClone(DEFAULT_FINANCE));
    const what = input.robux ? `${input.robux.toLocaleString("es-CO")} Robux · ${input.delivery}` : input.product;
    const movements = f.movements ?? [];
    if (movements.length >= 500) throw new DomainError("movements", "El historial de efectivo está lleno. Pasa los movimientos viejos al efectivo inicial.", 409);
    const movementId = newId("mv_").slice(0, 40);
    f.movements = [{ id: movementId, partner: input.partner, amount: input.cop, note: `Venta ${what} · @${r.username}`.slice(0, 80), date: input.date }, ...movements];
    if (input.account) {
      const acc = f.accounts.find((x) => x.id === input.account!.id);
      if (!acc) throw new DomainError("account", "Esa cuenta ya no está en Finanzas.", 404);
      acc.balance = input.account.left;
    }
    db.externalSales.unshift({
      id, date: input.date, at: new Date().toISOString(), by: actor,
      roblox: { userId: r.userId, username: r.username, displayName: r.displayName },
      robux: input.robux, what, cop: input.cop, method: input.method, partner: input.partner, movementId, public: input.announce,
    });
    audit(db, actor, "sale.external", `${what} · ${input.cop} COP · @${r.username}`);
    return db.externalSales[0]!;
  });
  // Después de guardar: si Discord falla, la venta queda registrada igual.
  if (created && input.announce) await announceExternalSale(created);
  return { id };
}

/** Quita una venta mal registrada y su entrada de efectivo. Los Robux de la cuenta se corrigen a mano en Finanzas. */
export async function removeExternalSale(id: string, actor: string) {
  return mutateDb((db) => {
    const x = db.externalSales?.find((e) => e.id === id);
    if (!x) throw new DomainError("not_found", "Esa venta ya no existe.", 404);
    db.externalSales = db.externalSales!.filter((e) => e !== x);
    // Sin la venta, su reseña deja de ser compra verificada.
    for (const r of db.reviews) if (r.externalSaleId === id) { delete r.externalSaleId; r.verified = false; }
    const f = db.settings.finance;
    if (f?.movements) f.movements = f.movements.filter((m) => m.id !== x.movementId);
    audit(db, actor, "sale.external_removed", `${x.what} · ${x.cop} COP · @${x.roblox.username}`);
  });
}
