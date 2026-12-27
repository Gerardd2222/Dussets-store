import "server-only";
import { contactEmail, orderLink } from "./guests.ts";
import { readDb } from "./store.ts";
import { emailProvider, orderEmail, sendEmail } from "./email.ts";
import { formatMoney } from "./domain/money.ts";

// Correos al cliente sobre su pedido. Se llaman después de guardar (onCommit). Sin correo configurado no hacen nada.

export async function notifyOrder(code: string, kind: "created" | "paid" | "refunded" | "delivered"): Promise<void> {
  if (!emailProvider()) return;
  const db = await readDb();
  const o = db.orders.find((x) => x.code === code);
  const u = o ? db.users.find((x) => x.id === o.userId) : undefined;
  if (!o || !u) return;
  const base = (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");
  const total = formatMoney(o.accepted.totalMinor, o.currency);
  const what = o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} × ` : ""}${l.name} para @${l.recipient.username}`);
  const text = {
    created: { title: "Guardamos tu pedido", intro: `Tu pedido ${o.code} por ${total} (${o.currency}) está guardado. Con el botón puedes pagarlo, si aún no lo hiciste, y ver cómo va. No compartas este correo: el enlace abre tu pedido.`, cta: "Seguir mi pedido" },
    paid: { title: "Recibimos tu pago", intro: `Tu pago de ${total} (${o.currency}) por el pedido ${o.code} está confirmado. Ya está en la cola de entrega.`, cta: "Ver mi pedido" },
    refunded: { title: "Te devolvimos tu dinero", intro: `Reembolsamos ${total} (${o.currency}) del pedido ${o.code} al mismo medio de pago. Según tu banco puede tardar unos días en verse.`, cta: "Ver el detalle" },
    delivered: { title: "Tu pedido fue entregado", intro: `Entregamos tu pedido ${o.code}. Si fue por Gamepass, Roblox puede mostrar los Robux como pendientes unos días.`, cta: "Ver mi pedido" },
  }[kind];
  try {
    await sendEmail(orderEmail({ to: contactEmail(u), base, ...(u.guest ? { link: orderLink(base, o) } : {}), code: o.code, ...text, discordUrl: kind === "paid" ? db.settings.community.discordUrl : null, lines: [...what, `Total: ${total} ${o.currency}`, `Método: ${o.accepted.paymentMethodName}`] }));
  } catch {
    console.error("[correo] no se pudo enviar el aviso del pedido");
  }
}
