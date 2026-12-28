// Compra sin registro contra el servidor en marcha (ROBLOX_GATEWAY=mock y claves falsas de Google/Discord; ver social.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { adminSignIn } from "./adminLogin.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SECRET = process.env.SESSION_SECRET ?? readFileSync(".env.local", "utf8").match(/^SESSION_SECRET=(.+)$/m)[1].trim();
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? readFileSync(".env.local", "utf8").match(/^ADMIN_TOKEN=(.+)$/m)[1].trim();
const PASS = "Cielo-Azul-2026";
const uid = Date.now().toString(36).slice(-6);
const social = (await (await fetch(`${BASE}/api/catalog`)).json()).settings.socialLogin?.includes("discord");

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
    return { status: res.status, json, text, to: res.headers.get("location") };
  };
  return { call, me: async () => (await call("/api/me")).json.user };
}
const guest = (c, email) => c.call("/api/auth/guest", { email, acceptTerms: true });
const register = (c, email, name) => c.call("/api/auth/register", { email, username: name, password: PASS, acceptTerms: true });
const quote = (c, extra = {}) => c.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "robux", net: 500, method: "group", recipientUsername: "demo_listo" }], ...extra });
async function buy(c) {
  const q = await quote(c);
  assert.equal(q.status, 200, q.text);
  const key = crypto.randomUUID();
  const body = { quoteId: q.json.quote.id, paymentMethod: "nequi", useBalance: false, acceptTerms: true, idempotencyKey: key };
  const [a, b] = await Promise.all([c.call("/api/checkout/order", body), c.call("/api/checkout/order", body)]);
  assert.equal(a.status, 200, a.text);
  assert.equal(b.json.code, a.json.code, "tocar dos veces Pagar no crea dos pedidos");
  const id = (await c.call(`/api/orders/${a.json.code}`)).json.order.id;
  return { code: a.json.code, id };
}
const link = async (code) => {
  const db = JSON.parse(readFileSync(process.env.DATA_FILE ?? ".data/db.json", "utf8"));
  return `/seguir/${code}?t=${createHmac("sha256", SECRET).update(`seguir-pedido:${db.orders.find((o) => o.code === code).id}`).digest("base64url")}`;
};

test("compra solo con el correo: un pedido, y el enlace lo abre en otro navegador", async () => {
  const c = client();
  assert.equal((await c.call("/api/auth/guest", { email: `i-${uid}@test.dev` })).status, 422, "hay que aceptar los términos");
  assert.equal((await guest(c, `i-${uid}@test.dev`)).status, 200);
  const me = await c.me();
  assert.equal(me.email, `i-${uid}@test.dev`);
  assert.equal(me.guest, true);
  const { code } = await buy(c);
  const other = client();
  assert.equal((await other.call(`/api/orders/${code}`)).status, 401);
  assert.match((await other.call(`/seguir/${code}?t=falso`)).to, /\/entrar\?acceso=enlace/);
  assert.equal(await other.me(), null);
  assert.match((await other.call(await link(code))).to, new RegExp(`/cuenta/pedidos/${code}$`));
  assert.equal((await other.call(`/api/orders/${code}`)).status, 200);
  // Lo que es solo para cuentas.
  assert.equal((await c.call("/api/me/password", { password: "Otra-Clave-Larga-9" })).status, 403);
  assert.equal((await quote(c, { promoCode: "DUSSETSCHRISTMAS" })).status, 422);
});

test("escribir el correo de otra persona no abre su cuenta ni revela que existe", async () => {
  const email = `duena-${uid}@test.dev`;
  const owner = client();
  await register(owner, email, `duena_${uid}`);
  const mine = await buy(owner);
  const c = client();
  const a = await guest(c, email);
  const b = await guest(client(), `nadie-${uid}@test.dev`);
  assert.equal(a.status, b.status);
  assert.deepEqual(Object.keys(a.json.user), Object.keys(b.json.user));
  assert.equal((await c.call(`/api/orders/${mine.code}`)).status, 404, "no ve los pedidos de la dueña");
  const his = await buy(c);
  // La cuenta con contraseña no comprobó su correo: el pedido del invitado no pasa a ella al entrar.
  const again = client();
  await again.call("/api/auth/login", { identifier: email, password: PASS });
  assert.equal((await again.call(`/api/orders/${his.code}`)).status, 404);
  assert.equal((await again.call(`/api/orders/${mine.code}`)).status, 200);
});

test("los pedidos de invitado pasan a la cuenta: mismo navegador, o correo comprobado", { skip: social ? false : "sin claves falsas de Discord" }, async () => {
  const c = client();
  await guest(c, `pasa-${uid}@test.dev`);
  const o = await buy(c);
  assert.equal((await register(c, `pasa-${uid}@test.dev`, `pasa_${uid}`)).status, 200);
  assert.equal((await c.me()).guest, false);
  assert.equal((await c.call(`/api/orders/${o.code}`)).status, 200, "mismo navegador");
  assert.match((await client().call(await link(o.code))).to, /\/entrar\?next=/, "ya es de una cuenta: el enlace no abre sesión");

  const email = `disc-${uid}@test.dev`;
  const g = client();
  await guest(g, email);
  const p = await buy(g);
  const d = client();
  const s = new URL((await d.call("/api/auth/social/discord")).to).searchParams;
  const code = Buffer.from(JSON.stringify({ challenge: s.get("code_challenge"), me: { id: `gst${uid}`, email, verified: true } })).toString("base64url");
  await d.call(`/api/auth/social/discord/volver?state=${s.get("state")}&code=${code}`);
  assert.equal((await d.me()).email, email);
  assert.equal((await d.call(`/api/orders/${p.code}`)).status, 200, "correo verificado por Discord");
  assert.equal(await g.me(), null, "la cuenta temporal ya no existe");
});

test("un invitado nuevo no reinicia el límite de los medios con contracargo", async (t) => {
  // dLocal Go está apagado en la tienda: la tarjeta se enciende solo durante esta prueba.
  const admin = client();
  await adminSignIn(admin, ADMIN_TOKEN);
  const st = (await admin.call("/api/admin")).json.settings;
  const setCard = (on) => admin.call("/api/admin", { action: "settings", settings: { supportHours: st.supportHours, deliveredRobuxClaim: st.deliveredRobuxClaim, paymentMethods: { dlocalgo_card: on } } });
  assert.equal((await setCard(true)).status, 200);
  t.after(() => setCard(false));
  const q = (c) => c.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "robux", net: 1500, method: "group", recipientUsername: "demo_noventa" }] });
  const card = (r) => r.json.quote.methods.find((m) => m.method === "dlocalgo_card");
  const a = client();
  await guest(a, `lim1-${uid}@test.dev`);
  const first = await q(a);
  if (!card(first)?.available) return t.skip("sin claves falsas de dLocal Go, o ya hubo una compra de prueba hoy");
  // La pasarela falsa no responde, pero el pedido queda guardado y cuenta para el límite.
  await a.call("/api/checkout/order", { quoteId: first.json.quote.id, paymentMethod: "dlocalgo_card", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID(), signature: { name: "Persona De Prueba", accept: true } });
  const b = client();
  await guest(b, `lim2-${uid}@test.dev`);
  assert.equal(card(await q(b)).available, false, "otro correo, misma cuenta de Roblox");
});

test("pase: se rechaza si el juego es privado o no tiene cuestionario, aunque peguen el enlace", async () => {
  const c = client();
  await guest(c, `pase-${uid}@test.dev`);
  const verify = (recipientUserId, pass) => c.call("/api/robux/verify", { recipientUserId, net: 1000, pass });
  const ok = await verify(9_000_002, 5_000_002);
  assert.equal(ok.json.status, "valid");
  assert.equal(ok.json.pass.minimumAge, 16);
  assert.deepEqual((await verify(9_000_002, "https://www.roblox.com/game-pass/5000008/x")).json.problems, ["not_public"]);
  assert.deepEqual((await verify(9_000_005, 5_000_009)).json.problems, ["not_rated"]);
});

test("enlace de amigo: lleva a la dirección pública, avisa del descuento y lo aplica al crear la cuenta", async () => {
  const a = client();
  await register(a, `inv-${uid}@test.dev`, `inv_${uid}`);
  const code = `INV${uid.toUpperCase()}`;
  assert.equal((await a.call("/api/referrals/code", { code })).status, 200);
  const bps = Date.now() < Date.parse("2027-01-07T05:00:00Z") ? 1000 : 500; // promoción de fin de año
  const f = client();
  assert.equal((await f.call(`/r/${code}`)).to, `${BASE}/entrar?modo=registro&amigo=${code}`);
  assert.equal((await f.call("/api/me")).json.invite.discountBps, bps);
  assert.equal((await client().call("/api/me")).json.invite, null);
  await guest(f, `fri-${uid}@test.dev`);
  assert.equal((await quote(f)).json.quote.discountMinor, 0, "sin cuenta no hay descuento de amigo");
  await register(f, `fri-${uid}@test.dev`, `fri_${uid}`);
  const q = (await quote(f)).json.quote;
  assert.equal(q.discountMinor, Math.floor((q.subtotalMinor * bps) / 10_000));
  assert.equal((await f.call("/api/me")).json.invite, null);
});
