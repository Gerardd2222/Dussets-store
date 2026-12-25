import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { publicBase, startSession } from "./auth.ts";
import { discordIdentity, googleIdentity, isSocialProvider, SOCIAL_PROVIDERS, SocialError, type SocialErrorCode, type SocialIdentity, type SocialProvider } from "./domain/social.ts";
import { linkReferral, REF_COOKIE } from "./referrals.ts";
import { rateLimit } from "./security.ts";
import { revokeAllIn } from "./sessions.ts";
import { audit, mutateDb, newId, type User } from "./store.ts";
import { safeNextPath } from "../lib/safeNext.ts";

// Entrar con Google o Discord (OAuth 2.0, código de autorización con PKCE, state y nonce).
// Dussets nunca ve la contraseña de esos servicios ni guarda sus tokens: solo el identificador y el correo.
// Cada opción aparece únicamente si están sus dos claves en el servidor.

const PROVIDERS: Record<SocialProvider, { env: string; authorize: string; token: string; scope: string }> = {
  google: { env: "GOOGLE", authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", scope: "openid email" },
  discord: { env: "DISCORD", authorize: "https://discord.com/oauth2/authorize", token: "https://discord.com/api/oauth2/token", scope: "identify email" },
};
const creds = (p: SocialProvider) => ({ id: process.env[`${PROVIDERS[p].env}_CLIENT_ID`] ?? "", secret: process.env[`${PROVIDERS[p].env}_CLIENT_SECRET`] ?? "" });
const enabled = (p: SocialProvider) => !!(creds(p).id && creds(p).secret);
export const socialProviders = (): SocialProvider[] => SOCIAL_PROVIDERS.filter(enabled);

const TTL_S = 600;
const isProd = () => process.env.NODE_ENV === "production";
const cookieName = () => (isProd() ? "__Host-ds_social" : "ds_social");
const cookieOptions = () => ({ httpOnly: true, secure: isProd(), sameSite: "lax" as const, path: "/" });
interface Attempt { p: SocialProvider; state: string; verifier: string; nonce: string; next: string; exp: number }

const random = () => randomBytes(32).toString("base64url");
const callback = (p: SocialProvider, base: string) => `${base}/api/auth/social/${p}/volver`;
/** Después de entrar nunca se vuelve a /entrar ni a una ruta de la API. */
const destination = (next: string | null) => {
  const n = safeNextPath(next);
  return /^\/(api|entrar)(\/|\?|$)/.test(n) ? "/cuenta" : n;
};
const redirect = (url: string) => new Response(null, { status: 302, headers: { location: url, "cache-control": "no-store" } });
const failed = (base: string, code: SocialErrorCode, next: string) => redirect(`${base}/entrar?acceso=${code}&next=${encodeURIComponent(next)}`);

export async function startSocial(req: Request, provider: string): Promise<Response> {
  if (!isSocialProvider(provider) || !enabled(provider)) return new Response("No encontrado", { status: 404 });
  const url = new URL(req.url);
  const base = publicBase(url.origin);
  const next = destination(url.searchParams.get("next"));
  if (!(await rateLimit("login-social", 30, 10 * 60_000))) return failed(base, "intentos", next);
  const a: Attempt = { p: provider, state: random(), verifier: random(), nonce: random(), next, exp: Date.now() + TTL_S * 1000 };
  (await cookies()).set(cookieName(), Buffer.from(JSON.stringify(a)).toString("base64url"), { ...cookieOptions(), maxAge: TTL_S });
  const to = new URL(PROVIDERS[provider].authorize);
  to.search = new URLSearchParams({
    client_id: creds(provider).id,
    redirect_uri: callback(provider, base),
    response_type: "code",
    scope: PROVIDERS[provider].scope,
    state: a.state,
    code_challenge: createHash("sha256").update(a.verifier).digest("base64url"),
    code_challenge_method: "S256",
    ...(provider === "google" ? { nonce: a.nonce, prompt: "select_account" } : {}),
  }).toString();
  return redirect(to.toString());
}

function readAttempt(raw: string | undefined): Attempt | null {
  try {
    const a = JSON.parse(Buffer.from(raw ?? "", "base64url").toString("utf8")) as Attempt;
    return typeof a.state === "string" && typeof a.verifier === "string" && typeof a.nonce === "string" && a.exp > Date.now() ? a : null;
  } catch {
    return null;
  }
}
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function finishSocial(req: Request, provider: string): Promise<Response> {
  if (!isSocialProvider(provider) || !enabled(provider)) return new Response("No encontrado", { status: 404 });
  const url = new URL(req.url);
  const base = publicBase(url.origin);
  const jar = await cookies();
  const a = readAttempt(jar.get(cookieName())?.value);
  jar.set(cookieName(), "", { ...cookieOptions(), maxAge: 0 }); // un solo uso
  const next = destination(a?.next ?? null);
  if (!(await rateLimit("login-social-back", 30, 10 * 60_000))) return failed(base, "intentos", next);
  // El state une la respuesta con el navegador que empezó: sin él, otra página podría meter su propia cuenta.
  if (!a || a.p !== provider || !same(a.state, url.searchParams.get("state") ?? "")) return failed(base, "vencido", next);
  const code = url.searchParams.get("code");
  if (!code) return failed(base, "cancelado", next);
  try {
    const user = await signInWith(await fetchIdentity(provider, code, a, callback(provider, base)), jar.get(REF_COOKIE)?.value ?? null);
    await startSession(user);
    return redirect(`${base}${next}`);
  } catch (e) {
    if (e instanceof SocialError) return failed(base, e.code, next);
    console.error(`[acceso] ${provider}:`, (e as Error).message);
    return failed(base, "error", next);
  }
}

async function fetchIdentity(p: SocialProvider, code: string, a: Attempt, redirectUri: string): Promise<SocialIdentity> {
  const { id, secret } = creds(p);
  const res = await fetch(PROVIDERS[p].token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: a.verifier }),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const t = (await res.json()) as { id_token?: string; access_token?: string };
  if (p === "google") return googleIdentity(t.id_token ?? "", { clientId: id, nonce: a.nonce });
  const me = await fetch("https://discord.com/api/users/@me", { headers: { authorization: `Bearer ${t.access_token ?? ""}` }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!me.ok) throw new Error(`perfil ${me.status}`);
  return discordIdentity(await me.json());
}

/** Encuentra la cuenta por su identidad ya unida; si no, por el correo verificado; si no existe, la crea. */
async function signInWith(i: SocialIdentity, refCode: string | null): Promise<User> {
  return mutateDb((db) => {
    const now = new Date().toISOString();
    const linked = db.users.find((u) => !u.deletedAt && u.social?.[i.provider]?.sub === i.sub);
    if (linked) return linked;
    const link = { sub: i.sub, at: now };
    let u = db.users.find((x) => !x.deletedAt && x.email === i.email);
    if (!u) {
      u = { id: newId("u_"), email: i.email, emailVerifiedAt: now, social: { [i.provider]: link }, createdAt: now, role: "customer", prefs: { currency: "COP", language: "es" }, notificationsSeenAt: null };
      db.users.push(u);
      audit(db, "system", "user.create", `${u.id} (${i.provider})`);
      linkReferral(db, u, refCode);
      return u;
    }
    if (u.social?.[i.provider]) throw new SocialError("otra");
    // Al registrarse con contraseña no se comprueba el correo: esa contraseña pudo ponerla otra persona. Quien
    // entra ahora sí demostró que el correo es suyo, así que se quita y se cierran las sesiones abiertas.
    if (u.passwordHash && !u.emailVerifiedAt && !u.adminTotp) {
      delete u.passwordHash;
      u.sessionVersion = (u.sessionVersion ?? 0) + 1;
      revokeAllIn(db, "user", u.id);
      audit(db, "system", "user.unverified_password_removed", u.id);
    }
    u.failedLogins = 0;
    u.lockedUntil = null;
    u.emailVerifiedAt ??= now;
    u.social = { ...u.social, [i.provider]: link };
    audit(db, "system", "user.social_linked", `${u.id} (${i.provider})`);
    return u;
  });
}
