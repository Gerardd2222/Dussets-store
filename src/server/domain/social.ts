// Entrar con Google o Discord: reglas puras (sin red ni base de datos), para poder probarlas.

export const SOCIAL_PROVIDERS = ["google", "discord"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];
export const isSocialProvider = (v: string): v is SocialProvider => (SOCIAL_PROVIDERS as readonly string[]).includes(v);

/** Lo único que se usa del proveedor: su identificador fijo de la persona y el correo que ya verificó. */
export interface SocialIdentity { provider: SocialProvider; sub: string; email: string }

/** Avisos que se muestran al volver a /entrar. */
export const SOCIAL_ERRORS = {
  cancelado: "No se completó el acceso. Puedes intentarlo otra vez o entrar con tu correo.",
  vencido: "El intento de acceso venció. Vuelve a tocar el botón.",
  correo: "Esa cuenta no tiene un correo verificado. Verifícalo allí o entra con tu correo aquí.",
  otra: "El correo de esa cuenta ya está unido a otra cuenta de ese servicio. Entra con tu correo o escríbenos a soporte.",
  intentos: "Demasiados intentos. Espera unos minutos.",
  enlace: "Ese enlace no es válido. Usa el del último correo o entra con tu correo para ver tu pedido.",
  error: "No pudimos conectar con ese servicio. Intenta de nuevo en un momento.",
} as const;
export type SocialErrorCode = keyof typeof SOCIAL_ERRORS;

export class SocialError extends Error {
  code: SocialErrorCode;
  constructor(code: SocialErrorCode) {
    super(code);
    this.code = code;
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function identity(provider: SocialProvider, sub: unknown, email: unknown, verified: unknown): SocialIdentity {
  if (typeof sub !== "string" || !/^[A-Za-z0-9_-]{1,255}$/.test(sub)) throw new SocialError("error");
  const e = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (verified !== true || !EMAIL.test(e) || e.length > 254) throw new SocialError("correo");
  return { provider, sub, email: e };
}

/**
 * Datos del id_token de Google. Llega directo de Google por HTTPS (no pasa por el navegador), así que según
 * OpenID Connect (3.1.3.7) basta con validar emisor, destinatario, vigencia y el nonce de este intento.
 */
export function googleIdentity(idToken: string, o: { clientId: string; nonce: string; now?: number }): SocialIdentity {
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(idToken.split(".")[1]!, "base64url").toString("utf8"));
  } catch {
    throw new SocialError("error");
  }
  const now = (o.now ?? Date.now()) / 1000;
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") throw new SocialError("error");
  if (c.aud !== o.clientId || c.nonce !== o.nonce) throw new SocialError("error");
  if (typeof c.exp !== "number" || c.exp < now - 60) throw new SocialError("vencido");
  return identity("google", c.sub, c.email, c.email_verified);
}

export const discordIdentity = (me: { id?: unknown; email?: unknown; verified?: unknown }): SocialIdentity => identity("discord", me.id, me.email, me.verified);

/** Instagram, Facebook y TikTok abren las páginas en su propio navegador, y Google no deja entrar desde ahí. */
export const isInAppBrowser = (ua: string): boolean => /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok|; wv\)/i.test(ua);
