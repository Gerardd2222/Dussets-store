import "server-only";
import { contactEmail } from "./guests.ts";
import { z } from "zod";
import { audit, mutateDb, readDb, type User } from "./store.ts";
import { publicOrder } from "./checkout.ts";
import { DomainError } from "./errors.ts";
import { verifyPassword } from "./domain/password.ts";
import { revokeAllIn } from "./sessions.ts";
import { savedRecipients } from "./robuxStore.ts";

// Derechos del titular de los datos (Ley 1581 de 2012): conocer (descargar) y suprimir (eliminar la cuenta).
// Los pedidos y movimientos se conservan sin datos de contacto: la ley contable obliga a guardarlos.

/** Todo lo que la tienda guarda de una persona, en un archivo legible. Nunca incluye hashes ni secretos. */
export async function exportMyData(user: User) {
  const db = await readDb();
  const mine = (id: string | undefined | null) => id === user.id;
  return {
    generadoEl: new Date().toISOString(),
    explicacion: "Datos que Dussets Store guarda de tu cuenta. Las contraseñas no se guardan en texto: solo una huella cifrada, que no se incluye.",
    cuenta: {
      correo: contactEmail(user),
      usuario: user.username ?? null,
      creadaEl: user.createdAt,
      preferencias: user.prefs,
      tieneContraseña: !!user.passwordHash,
      accesosUnidos: Object.keys(user.social ?? {}),
      codigoReferido: user.referralCode ?? null,
      invitadoPor: user.referredBy ? "sí" : "no",
      membresia: user.membership ?? null,
    },
    pedidos: db.orders.filter((o) => mine(o.userId)).map((o) => publicOrder(o, db)),
    movimientosBilletera: db.ledger.filter((e) => mine(e.userId)).map((e) => ({ tipo: e.kind, unidad: e.unit, monto: e.amount, estado: e.status, nota: e.note ?? null, fecha: e.createdAt })),
    conversacionesSoporte: db.conversations.filter((c) => mine(c.userId)).map((c) => ({ creada: c.createdAt, mensajes: c.messages.map((m) => ({ de: m.role, texto: m.text, fecha: m.at })) })),
    reseñas: db.reviews.filter((r) => mine(r.userId)).map((r) => ({ calificacion: r.rating, comentario: r.comment, estado: r.status, nombrePublico: r.name })),
    usuariosRobloxUsados: await savedRecipients(user.id),
  };
}

export const deleteAccountSchema = z.object({
  confirm: z.literal("ELIMINAR", { message: "Escribe ELIMINAR para confirmar." }),
  password: z.string().max(200).optional(),
});

export async function deleteMyAccount(userId: string, input: z.infer<typeof deleteAccountSchema>) {
  return mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (!u || u.deletedAt) throw new DomainError("not_found", "Cuenta no encontrada.", 404);
    if (u.passwordHash && !verifyPassword(input.password ?? "", u.passwordHash)) throw new DomainError("password", "La contraseña no es correcta.", 403);
    // Con pedidos en curso no se elimina: el cliente podría perder lo que pagó.
    const open = db.orders.filter((o) => o.userId === u.id && !o.cancelledAt && (o.payment === "refund_pending" || (o.payment === "paid" && o.lines.some((l) => !["delivered", "cancelled", "failed"].includes(l.fulfillment)))));
    if (open.length) throw new DomainError("open_orders", `Tienes pedidos en curso (${open.map((o) => o.code).join(", ")}). Cuando se entreguen podrás eliminar tu cuenta, o escríbenos en soporte.`, 409);
    for (const o of db.orders) if (o.userId === u.id && o.payment === "pending" && !o.cancelledAt) o.cancelledAt = new Date().toISOString();
    // Datos personales fuera; la cuenta queda como registro anónimo para los pedidos ya hechos.
    const anon = `eliminada-${u.id.slice(-10)}@cuentas.invalid`;
    u.email = anon;
    delete u.username;
    delete u.passwordHash;
    delete u.social;
    delete u.guest;
    delete u.emailVerifiedAt;
    delete u.referralCode;
    u.adminTotp = null;
    u.adminTotpPending = null;
    u.membership = null;
    // Las reseñas publicadas quedan sin autor (ya se muestran con el nombre abreviado).
    for (const r of db.reviews) if (r.userId === u.id) delete r.userId;
    u.deletedAt = new Date().toISOString();
    db.conversations = db.conversations.filter((c) => c.userId !== u.id);
    db.passwordResets = db.passwordResets.filter((r) => r.userId !== u.id);
    revokeAllIn(db, "user", u.id);
    revokeAllIn(db, "admin", u.id);
    audit(db, `user:${u.id}`, "account.deleted", "Eliminada por su titular (datos personales borrados; pedidos conservados)");
    return { deleted: true };
  });
}
