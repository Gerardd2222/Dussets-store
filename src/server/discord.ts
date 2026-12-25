import "server-only";
import { readDb, type Order, type Review } from "./store.ts";
import type { ExternalSale } from "./externalSales.ts";
import { commerceEnabled } from "./errors.ts";
import { maskUser } from "./services.ts";
import { formatRobux } from "./domain/money.ts";

// Avisos públicos en el Discord de Dussets por webhooks (uno por canal). Solo el servidor conoce las URL.
// - DISCORD_WEBHOOK_COMPRAS: cada pedido pagado → canal de compras (usuario de Roblox enmascarado, como en la página).
// - DISCORD_WEBHOOK_VOUCHES: cada reseña aprobada en /admin → canal de vouches.
// Nunca se publican pedidos ni reseñas de la demostración: el canal no puede mostrar compras que no existieron.
// Si Discord falla, la tienda sigue igual: el aviso se pierde y queda en el registro.

const BRAND = 0x5865f2;
const STAR = "⭐";

function webhookUrl(name: "DISCORD_WEBHOOK_COMPRAS" | "DISCORD_WEBHOOK_VOUCHES"): string | null {
  const v = process.env[name]?.trim();
  return v && /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(v) ? v : null;
}

const publicBase = () => (process.env.PUBLIC_URL || "").replace(/\/+$/, "");
const avatarUrl = (userId: number) => (publicBase() ? `${publicBase()}/api/roblox/avatar/${userId}` : undefined);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

type Embed = {
  title: string;
  description?: string;
  color: number;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  thumbnail?: { url: string };
  footer?: { text: string };
  timestamp?: string;
};

export async function postWebhook(url: string, embed: Embed, username = "Dussets Store"): Promise<boolean> {
  try {
    const r = await fetch(`${url}?wait=true`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // allowed_mentions vacío: un texto de un cliente nunca puede hacer @everyone ni mencionar a nadie.
      body: JSON.stringify({ username, embeds: [embed], allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) console.error(`[discord] el webhook respondió ${r.status}`);
    return r.ok;
  } catch {
    console.error("[discord] no se pudo enviar el aviso");
    return false;
  }
}

/** Qué se compró, en una línea por producto: "1.000 Robux · Gamepass" o "2 × Fast Boats". */
function linesText(o: Pick<Order, "lines">): string {
  return o.lines
    .filter((l) => l.kind !== "membership")
    .map((l) => (l.kind === "robux" && l.robux ? `${formatRobux(l.robux.net)} Robux · ${l.robux.method === "gamepass" ? "Gamepass" : "Grupo"}` : `${l.quantity > 1 ? `${l.quantity} × ` : ""}${l.name}`))
    .join("\n");
}

export function purchaseEmbed(o: Pick<Order, "code" | "lines">, at = new Date().toISOString()): Embed | null {
  const what = linesText(o);
  if (!what) return null; // solo la membresía Plus: no es una compra para el canal
  const r = o.lines.find((l) => l.kind !== "membership")?.recipient;
  const thumb = r ? avatarUrl(r.userId) : undefined;
  return {
    title: "🛒 Nueva compra",
    color: BRAND,
    fields: [
      { name: "Usuario", value: r ? maskUser(r.username) : "Cliente", inline: true },
      { name: "Pedido", value: `\`${o.code}\``, inline: true },
      { name: "Compró", value: cut(what, 1000) },
    ],
    ...(thumb ? { thumbnail: { url: thumb } } : {}),
    footer: { text: "Dussets Store · ¿Es la tuya? Revísala en Mis pedidos" },
    timestamp: at,
  };
}

export function reviewEmbed(r: Pick<Review, "rating" | "comment" | "verified" | "name">, product: string | null, thumb?: string, at = new Date().toISOString()): Embed {
  const stars = STAR.repeat(Math.max(1, Math.min(5, r.rating)));
  const fields = [{ name: "Compra verificada", value: r.verified ? "✅ Sí" : "—", inline: true }];
  if (product) fields.push({ name: "Producto", value: cut(product, 200), inline: true });
  return {
    title: "Nueva reseña",
    description: `${stars} **${r.rating}/5**\n\n${cut(r.comment, 1500)}`,
    color: 0xf5b301,
    fields,
    ...(thumb ? { thumbnail: { url: thumb } } : {}),
    footer: { text: `${r.name} · Dussets Store` },
    timestamp: at,
  };
}

/** Pedido pagado → canal de compras. */
export async function announcePurchase(code: string): Promise<void> {
  const url = webhookUrl("DISCORD_WEBHOOK_COMPRAS");
  if (!url) return;
  const o = (await readDb()).orders.find((x) => x.code === code);
  if (!o || o.demo) return;
  const embed = purchaseEmbed(o);
  if (embed) await postWebhook(url, embed);
}

/** Venta por fuera registrada en /admin → canal de compras. Mismo aviso que un pedido: sin precio y con el usuario enmascarado. */
export async function announceExternalSale(x: Pick<ExternalSale, "roblox" | "what" | "at">): Promise<void> {
  const url = webhookUrl("DISCORD_WEBHOOK_COMPRAS");
  if (!url || !commerceEnabled()) return;
  const thumb = avatarUrl(x.roblox.userId);
  await postWebhook(url, {
    title: "🛒 Nueva compra",
    color: BRAND,
    fields: [
      { name: "Usuario", value: maskUser(x.roblox.username), inline: true },
      { name: "Compró", value: cut(x.what, 1000), inline: true },
    ],
    ...(thumb ? { thumbnail: { url: thumb } } : {}),
    footer: { text: "Dussets Store" },
    timestamp: x.at,
  });
}

/** Reseña aprobada → canal de vouches. */
export async function announceReview(id: string): Promise<void> {
  const url = webhookUrl("DISCORD_WEBHOOK_VOUCHES");
  if (!url) return;
  const db = await readDb();
  const r = db.reviews.find((x) => x.id === id);
  if (!r || r.demo || r.status !== "approved") return;
  const o = r.orderCode ? db.orders.find((x) => x.code === r.orderCode) : undefined;
  const recipient = o?.lines.find((l) => l.kind !== "membership")?.recipient;
  await postWebhook(url, reviewEmbed(r, o ? linesText(o) || null : null, recipient ? avatarUrl(recipient.userId) : undefined));
}
