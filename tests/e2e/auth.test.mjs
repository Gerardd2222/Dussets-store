// Cuentas con contraseña, recuperación, sesiones y la foto del usuario de Roblox, contra el servidor en marcha.
// Requisitos: ROBLOX_GATEWAY=mock npm run dev   ·   BASE_URL=http://localhost:3000 npm run test:e2e

import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

function client() {
  const jar = new Map();
  const call = async (path, body) => {
    const headers = { origin: BASE };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(BASE + path, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      const v = kv.slice(i + 1);
      if (v) jar.set(kv.slice(0, i), v);
      else jar.delete(kv.slice(0, i));
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text, headers: res.headers };
  };
  return { call, jar };
}

const uid = Date.now().toString(36).slice(-6);
const email = `cuenta-${uid}@test.dev`;
const username = `jugador_${uid}`;
const PASS = "Cielo-Azul-2026";

test("crear cuenta, entrar con correo o usuario, y errores sin revelar si la cuenta existe", async () => {
  const a = client();
  let r = await a.call("/api/auth/register", { email, username, password: "12345678", acceptTerms: true });
  assert.equal(r.status, 422, "contraseña débil");
  r = await a.call("/api/auth/register", { email, username, password: PASS, acceptTerms: false });
  assert.equal(r.status, 422, "sin aceptar términos");
  r = await a.call("/api/auth/register", { email, username, password: PASS, acceptTerms: true });
  assert.equal(r.status, 200, r.text);
  r = await a.call("/api/me");
  assert.equal(r.json.user.username, username);
  assert.equal(r.json.user.hasPassword, true);

  const dup = client();
  r = await dup.call("/api/auth/register", { email: `otro-${uid}@test.dev`, username: username.toUpperCase(), password: PASS, acceptTerms: true });
  assert.equal(r.status, 409, "usuario repetido (sin distinguir mayúsculas)");

  const b = client();
  r = await b.call("/api/auth/login", { identifier: email, password: PASS });
  assert.equal(r.status, 200, "entra con correo");
  const c = client();
  r = await c.call("/api/auth/login", { identifier: username.toUpperCase(), password: PASS });
  assert.equal(r.status, 200, "entra con usuario");

  const d = client();
  const wrong = await d.call("/api/auth/login", { identifier: email, password: "otra-cosa-99" });
  const ghost = await d.call("/api/auth/login", { identifier: `nadie-${uid}@test.dev`, password: "otra-cosa-99" });
  assert.equal(wrong.status, 401);
  assert.equal(ghost.status, 401);
  assert.equal(wrong.json.message, ghost.json.message, "mismo mensaje exista o no la cuenta");
});

test("recuperar contraseña: enlace de un solo uso que cierra las demás sesiones", async () => {
  const old = client();
  assert.equal((await old.call("/api/auth/login", { identifier: email, password: PASS })).status, 200);
  assert.ok((await old.call("/api/me")).json.user, "sesión abierta");

  const anon = client();
  const none = await anon.call("/api/auth/forgot", { email: `nadie-${uid}@test.dev` });
  assert.equal(none.status, 200);
  assert.equal(none.json.demoLink, null, "no revela cuentas inexistentes");
  const r = await anon.call("/api/auth/forgot", { email });
  assert.equal(r.status, 200);
  const token = new URL(r.json.demoLink).searchParams.get("token");
  assert.match(token, /^[\w-]{43}$/);

  assert.equal((await anon.call("/api/auth/reset", { token, password: "corta" })).status, 422);
  const NEW = "Montaña-Roja-77";
  const ok = await anon.call("/api/auth/reset", { token, password: NEW });
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await anon.call("/api/me")).json.user.email, email, "queda dentro con la nueva");
  assert.equal((await anon.call("/api/auth/reset", { token, password: "Otra-Mas-2026" })).status, 400, "el enlace no se reutiliza");

  assert.equal((await old.call("/api/me")).json.user, null, "la sesión anterior se cerró");
  assert.equal((await client().call("/api/auth/login", { identifier: email, password: PASS })).status, 401, "la vieja ya no sirve");
  assert.equal((await client().call("/api/auth/login", { identifier: username, password: NEW })).status, 200);
});

test("cuenta creada con código: puede ponerse contraseña y usuario desde ajustes", async () => {
  const a = client();
  const mail = `codigo-${uid}@test.dev`;
  const code = (await a.call("/api/auth/code", { email: mail })).json.demoCode;
  assert.equal((await a.call("/api/auth/verify", { email: mail, code })).status, 200);
  const r = await client().call("/api/auth/login", { identifier: mail, password: PASS });
  assert.equal(r.status, 401);
  assert.match(r.json.message, /aún no tiene contraseña/);
  assert.equal((await a.call("/api/me/password", { password: PASS })).status, 200);
  assert.equal((await a.call("/api/me/username", { username: `cod_${uid}` })).status, 200);
  assert.equal((await a.call("/api/me")).json.user.hasPassword, true, "esta sesión sigue abierta");
  assert.equal((await client().call("/api/auth/login", { identifier: `cod_${uid}`, password: PASS })).status, 200);
  assert.equal((await a.call("/api/me/password", { current: "mala-mala-1", password: "Otra-Nueva-2026" })).status, 400, "pide la actual");
});

test("bloqueo temporal tras 5 contraseñas incorrectas", async () => {
  const a = client();
  const mail = `bloqueo-${uid}@test.dev`;
  assert.equal((await a.call("/api/auth/register", { email: mail, username: `blq_${uid}`, password: PASS, acceptTerms: true })).status, 200);
  for (let i = 0; i < 5; i++) await client().call("/api/auth/login", { identifier: mail, password: `mala-clave-${i}` });
  const r = await client().call("/api/auth/login", { identifier: mail, password: PASS });
  assert.equal(r.status, 429, "bloqueada aunque la contraseña sea correcta");
});

test("comprar exige sesión; la foto del usuario de Roblox se sirve desde la tienda", async () => {
  const anon = client();
  assert.equal((await anon.call("/api/robux/recipient", { username: "demo_cliente" })).status, 401);
  const a = client();
  await a.call("/api/auth/login", { identifier: username, password: "Montaña-Roja-77" });
  const r = await a.call("/api/robux/recipient", { username: "demo_cliente" });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.recipient.avatarUrl, /^\/api\/roblox\/avatar\/\d+$/);
  const img = await fetch(BASE + r.json.recipient.avatarUrl);
  assert.equal(img.status, 200);
  assert.match(img.headers.get("content-type"), /^image\//);
  assert.equal((await fetch(BASE + "/api/roblox/avatar/abc")).status, 400);
});

test("transacciones: página protegida y visible con sesión", async () => {
  const anon = client();
  const r = await anon.call("/cuenta/transacciones");
  assert.ok([307, 308].includes(r.status), `redirige a entrar (${r.status})`);
  const a = client();
  await a.call("/api/auth/login", { identifier: username, password: "Montaña-Roja-77" });
  const page = await a.call("/cuenta/transacciones");
  assert.equal(page.status, 200);
  assert.match(page.text, /Transacciones/);
});
