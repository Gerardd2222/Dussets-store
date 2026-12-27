import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";

// Envío de correos. Proveedores:
//  - "resend": API HTTP de Resend (https://resend.com). Variables: RESEND_API_KEY y EMAIL_FROM
//    (p. ej. "Dussets Store <no-responder@tudominio.com>", con el dominio verificado en Resend).
//  - "log": solo para desarrollo. Guarda el correo como HTML en .data/outbox/ en vez de enviarlo.
// Nunca se registran en consola el enlace, el código ni el contenido del correo.

export type EmailProvider = "resend" | "log";
export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export function emailProvider(): EmailProvider | null {
  const p = process.env.EMAIL_PROVIDER;
  if (p === "resend" && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return "resend";
  if (p === "log" && process.env.NODE_ENV !== "production") return "log";
  return null;
}

export class EmailError extends Error {}

export async function sendEmail(mail: Email): Promise<void> {
  const provider = emailProvider();
  if (provider === "log") {
    const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), ".data/outbox");
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-${mail.to.replace(/[^a-z0-9]+/gi, "_")}.html`);
    await fs.writeFile(file, mail.html, "utf8");
    return;
  }
  if (provider !== "resend") throw new EmailError("Correo no configurado");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    // Solo el estado HTTP: el cuerpo podría repetir datos del correo.
    console.error("[correo] Resend respondió", res.status);
    throw new EmailError(`Resend ${res.status}`);
  }
}

// ---------- Plantillas (HTML compatible con clientes de correo: tablas y estilos en línea) ----------

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(opts: { base: string; preheader: string; icon: "lock" | "key" | "robux"; title: string; intro: string; body: string; footer: string }): string {
  const img = (name: string) => `${opts.base}/email/${name}.png`;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${esc(opts.title)}</title></head>
<body style="margin:0;padding:0;background:#050505;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050505;padding:32px 12px;font-family:Arial,Helvetica,sans-serif;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
    <tr><td style="padding:0 4px 20px;"><img src="${img("logo")}" width="164" height="42" alt="Dussets Store" style="display:block;border:0;"></td></tr>
    <tr><td style="background:#111111;border:1px solid #2a2a2a;border-radius:20px;padding:32px 28px;">
      <img src="${img(opts.icon)}" width="56" height="56" alt="" style="display:block;border:0;margin-bottom:20px;">
      <h1 style="margin:0 0 10px;font-size:26px;line-height:1.15;color:#f5f5f5;font-weight:700;">${esc(opts.title)}</h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#a1a1aa;">${opts.intro}</p>
      ${opts.body}
    </td></tr>
    <tr><td style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:#71717a;">${opts.footer}<br><br>Dussets Store · Nunca te pediremos tu contraseña de Roblox ni de tu correo.</td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;"><tr><td style="border-radius:999px;background:#f4f4f5;background-image:linear-gradient(180deg,#ffffff,#c9cbce);">
  <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#0a0a0a;text-decoration:none;border-radius:999px;">${esc(label)} &rarr;</a>
</td></tr></table>`;

export function resetPasswordEmail(opts: { to: string; link: string; base: string; username?: string | null; minutes: number }): Email {
  const hi = opts.username ? `Hola, @${esc(opts.username)}.` : "Hola.";
  return {
    to: opts.to,
    subject: "Crea tu contraseña nueva · Dussets Store",
    text: `${hi.replace(/<[^>]+>/g, "")}\n\nPediste cambiar la contraseña de tu cuenta de Dussets Store. Abre este enlace para crear una nueva (vence en ${opts.minutes} minutos y sirve una sola vez):\n${opts.link}\n\nSi no fuiste tú, ignora este correo: tu contraseña no cambia.`,
    html: layout({
      base: opts.base,
      preheader: `Tu enlace para crear una contraseña nueva vence en ${opts.minutes} minutos.`,
      icon: "lock",
      title: "Crea tu contraseña nueva",
      intro: `${hi} Pediste cambiar la contraseña de tu cuenta de Dussets Store. Toca el botón para elegir una nueva.`,
      body: `${button(opts.link, "Crear contraseña nueva")}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;border:1px solid #262626;border-radius:14px;"><tr><td style="padding:14px 16px;font-size:13px;line-height:1.6;color:#a1a1aa;">
        &#9201; Vence en <strong style="color:#f5f5f5;">${opts.minutes} minutos</strong> y sirve <strong style="color:#f5f5f5;">una sola vez</strong>.<br>
        &#128274; Al guardarla cerramos las demás sesiones abiertas de tu cuenta.
      </td></tr></table>
      <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#71717a;">¿El botón no abre? Copia este enlace en tu navegador:<br><span style="color:#a1a1aa;word-break:break-all;">${esc(opts.link)}</span></p>`,
      footer: "Si no pediste este cambio, ignora este correo: tu contraseña sigue igual y nadie puede usar el enlace sin acceso a tu correo.",
    }),
  };
}

export function loginCodeEmail(opts: { to: string; code: string; base: string; minutes: number }): Email {
  const spaced = opts.code.split("").join(" ");
  return {
    to: opts.to,
    subject: `${opts.code} es tu código para entrar · Dussets Store`,
    text: `Tu código para entrar a Dussets Store es ${opts.code}. Vence en ${opts.minutes} minutos. Si no lo pediste, ignora este correo.`,
    html: layout({
      base: opts.base,
      preheader: `Tu código es ${opts.code}. Vence en ${opts.minutes} minutos.`,
      icon: "key",
      title: "Tu código para entrar",
      intro: "Escríbelo en la tienda para entrar a tu cuenta. No lo compartas con nadie: nadie de Dussets te lo va a pedir.",
      body: `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;"><tr><td style="background:#f4f4f5;background-image:linear-gradient(180deg,#ffffff,#c9cbce);border-radius:16px;padding:16px 26px;font-family:'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:6px;color:#0a0a0a;">${esc(spaced)}</td></tr></table>
      <p style="margin:0;font-size:13px;color:#a1a1aa;">&#9201; Vence en <strong style="color:#f5f5f5;">${opts.minutes} minutos</strong>.</p>`,
      footer: "Si no intentaste entrar, ignora este correo. Tu cuenta sigue protegida.",
    }),
  };
}

/** Aviso de seguridad o de pagos a las cuentas de administración. `lines` son textos simples (se escapan). */
export function alertEmail(opts: { to: string; base: string; title: string; lines: string[]; footer?: string }): Email {
  const list = opts.lines.map((l) => `&bull; ${esc(l)}`).join("<br>");
  return {
    to: opts.to,
    subject: `${opts.title} · Dussets Store`,
    text: `${opts.title}\n\n${opts.lines.map((l) => `- ${l}`).join("\n")}\n\n${opts.footer ?? ""}`,
    html: layout({
      base: opts.base,
      preheader: opts.lines[0] ?? opts.title,
      icon: "lock",
      title: opts.title,
      intro: "Aviso automático de la tienda.",
      body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;border:1px solid #262626;border-radius:14px;"><tr><td style="padding:14px 16px;font-size:14px;line-height:1.7;color:#d4d4d8;">${list}</td></tr></table>`,
      footer: esc(opts.footer ?? "Si no reconoces esta actividad, entra al panel, revisa la Auditoría y cambia tus claves."),
    }),
  };
}

const discordBlock = (url: string, code: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #262626;"><tr><td style="padding:20px 0 0;font-size:14px;line-height:1.6;color:#a1a1aa;">
  <strong style="color:#f5f5f5;">¿Dudas con tu entrega?</strong><br>Escríbenos en Discord y dinos tu código <strong style="color:#f5f5f5;">${esc(code)}</strong>.
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 0;"><tr><td style="border-radius:999px;background:#5865f2;"><a href="${esc(url)}" target="_blank" style="display:inline-block;padding:11px 22px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px;">Abrir Discord</a></td></tr></table>
</td></tr></table>`;

/** Aviso al cliente sobre su pedido (pago confirmado, reembolso, entrega). Sin datos bancarios. */
export function orderEmail(opts: { to: string; base: string; code: string; title: string; intro: string; lines: string[]; cta: string; discordUrl?: string | null; link?: string }): Email {
  const link = opts.link ?? `${opts.base}/cuenta/pedidos/${opts.code}`;
  return {
    to: opts.to,
    subject: `${opts.title} · ${opts.code} · Dussets Store`,
    text: `${opts.title}\n\n${opts.intro}\n\n${opts.lines.map((l) => `- ${l}`).join("\n")}\n\nVer tu pedido: ${link}${opts.discordUrl ? `\n\n¿Dudas con tu entrega? Escríbenos en Discord con tu código ${opts.code}: ${opts.discordUrl}` : ""}`,
    html: layout({
      base: opts.base,
      preheader: opts.intro,
      icon: "robux",
      title: opts.title,
      intro: esc(opts.intro),
      body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;border:1px solid #262626;border-radius:14px;margin:0 0 24px;"><tr><td style="padding:14px 16px;font-size:14px;line-height:1.7;color:#d4d4d8;">${opts.lines.map((l) => esc(l)).join("<br>")}</td></tr></table>${button(link, opts.cta)}${opts.discordUrl ? discordBlock(opts.discordUrl, opts.code) : ""}`,
      footer: "Recibes este correo porque hiciste un pedido en Dussets Store. Nunca te pediremos contraseñas ni códigos por correo.",
    }),
  };
}
