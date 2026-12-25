// Entrar con Google y Discord contra el servidor en marcha. Requisitos: claves FALSAS (GOOGLE_CLIENT_ID=g-fake,
// GOOGLE_CLIENT_SECRET=x, DISCORD_CLIENT_ID=d-fake, DISCORD_CLIENT_SECRET=x) y NODE_OPTIONS="--import ./tests/e2e/socialMock.mjs".
import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PASS = "Cielo-Azul-2026";
const uid = Date.now().toString(36).slice(-6);
const on = (await (await fetch(`${BASE}/api/catalog`)).json()).settings.socialLogin?.length === 2;
const opts = { skip: on ? false : "servidor sin claves falsas de Google y Discord" };

function client() {
  const jar = new Map();
  const call = async (path, body) => {
    const res = await fetch(BASE + path, { method: body ? "POST" : "GET", redirect: "manual", headers: { origin: BASE, ...(body ? { "content-type": "application/json" } : {}), cookie: [...jar].map((x) => x.join("=")).join("; ") }, body: body && JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) {
      const kv = c.split(";")[0], i = kv.indexOf("="), v = kv.slice(i + 1);
      if (v) jar.set(kv.slice(0, i), v); else jar.delete(kv.slice(0, i));
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, to: res.headers.get("location") };
  };
  return { call, jar, me: async () => (await call("/api/me")).json.user };
}
async function start(c, p, next = "/checkout") {
  const r = await c.call(`/api/auth/social/${p}?next=${encodeURIComponent(next)}`);
  assert.equal(r.status, 302);
  return new URL(r.to).searchParams;
}
const code = (q, me) => Buffer.from(JSON.stringify({ challenge: q.get("code_challenge"), me })).toString("base64url");
async function social(c, p, sub, email, { verified = true, next, state } = {}) {
  const q = await start(c, p, next);
  const me = p === "google" ? { iss: "https://accounts.google.com", aud: q.get("client_id"), nonce: q.get("nonce"), exp: Date.now() / 1000 + 600, sub, email, email_verified: verified } : { id: sub, email, verified };
  return c.call(`/api/auth/social/${p}/volver?state=${state ?? q.get("state")}&code=${code(q, me)}`);
}

test("Google: crea la cuenta, vuelve a donde estaba y la segunda vez es la misma", opts, async () => {
  const email = `g-${uid}@test.dev`;
  const a = client();
  assert.equal((await social(a, "google", `g${uid}`, email)).to, `${BASE}/checkout`);
  const me = await a.me();
  assert.equal(me.email, email);
  assert.equal(me.hasPassword, false);
  const b = client();
  // Aunque cambie el correo en Google, sigue siendo la misma cuenta (manda el identificador).
  await social(b, "google", `g${uid}`, `nuevo-${email}`);
  assert.equal((await b.me()).email, email);
  // Discord con el mismo correo se une a la misma cuenta; otro Google con ese correo no.
  const d = client();
  await social(d, "discord", `d${uid}`, email);
  assert.equal((await d.me()).email, email);
  const x = client();
  assert.match((await social(x, "google", `otro${uid}`, email)).to, /acceso=otra/);
  assert.equal(await x.me(), null);
});

test("quien puso una contraseña con un correo ajeno pierde el acceso cuando entra el dueño", opts, async () => {
  const email = `victima-${uid}@test.dev`;
  const evil = client();
  assert.equal((await evil.call("/api/auth/register", { email, username: `evil_${uid}`, password: PASS, acceptTerms: true })).status, 200);
  const owner = client();
  await social(owner, "google", `v${uid}`, email);
  assert.equal((await owner.me()).email, email);
  assert.equal(await evil.me(), null, "su sesión se cerró");
  assert.equal((await evil.call("/api/auth/login", { identifier: email, password: PASS })).status, 401, "su contraseña ya no sirve");
});

test("respuestas falsas o incompletas no abren sesión ni redirigen fuera", opts, async () => {
  const c = client();
  assert.match((await social(c, "google", `s${uid}`, `s-${uid}@test.dev`, { state: "falso" })).to, /acceso=vencido/);
  assert.match((await social(c, "discord", `s${uid}`, `s-${uid}@test.dev`, { verified: false })).to, /acceso=correo/);
  const q = await start(c, "google");
  assert.match((await c.call(`/api/auth/social/google/volver?state=${q.get("state")}&error=access_denied`)).to, /acceso=cancelado/);
  const g = await start(c, "google");
  assert.match((await c.call(`/api/auth/social/discord/volver?state=${g.get("state")}&code=x`)).to, /acceso=vencido/, "no se mezclan servicios");
  const n = await start(c, "google");
  const me = { iss: "https://accounts.google.com", aud: "otra-app", nonce: n.get("nonce"), exp: Date.now() / 1000 + 600, sub: "z", email: "z@test.dev", email_verified: true };
  assert.match((await c.call(`/api/auth/social/google/volver?state=${n.get("state")}&code=${code(n, me)}`)).to, /acceso=error/);
  assert.equal(await c.me(), null);
  const o = client();
  assert.equal((await social(o, "discord", `o${uid}`, `o-${uid}@test.dev`, { next: "https://evil.example" })).to, `${BASE}/cuenta`);
  assert.equal((await c.call("/api/auth/social/facebook")).status, 404);
});

test("al eliminar la cuenta se borra la unión: entrar otra vez crea una cuenta nueva", opts, async () => {
  const email = `borra-${uid}@test.dev`;
  const a = client();
  await social(a, "discord", `b${uid}`, email);
  assert.equal((await a.call("/api/me/delete", { confirm: "ELIMINAR" })).status, 200);
  await social(a, "discord", `b${uid}`, email);
  assert.equal((await a.me()).email, email);
});
