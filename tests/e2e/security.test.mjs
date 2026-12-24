// Pruebas de seguridad controladas contra el servidor local (datos de prueba, nunca de clientes reales).
// Requisitos: ROBLOX_GATEWAY=mock npm run dev. Para el caso de pasarela cruzada, claves FALSAS de sandbox de
// Wompi en el entorno del servidor (WOMPI_PUBLIC_KEY=pub_test_x, etc.); si no están, ese caso se omite.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { ADMIN_EMAILS, adminSignIn, signInAccount } from "./adminLogin.mjs";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const env = readFileSync(".env.local", "utf8");
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? env.match(/^ADMIN_TOKEN=(.+)$/m)?.[1];
const TEST_SECRET = process.env.PAYMENT_TEST_WEBHOOK_SECRET ?? env.match(/^PAYMENT_TEST_WEBHOOK_SECRET=(.+)$/m)?.[1] ?? env.match(/^SESSION_SECRET=(.+)$/m)?.[1];

function client() {
  const jar = new Map();
  const call = async (path, body, extra = {}) => {
    const headers = { origin: BASE, ...extra };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(BASE + path, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), redirect: "manual" });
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
const PASS = "Cielo-Azul-2026";
const A = client();
const B = client();
const admin = client();

before(async () => {
  assert.equal((await A.call("/api/auth/register", { email: `sa-${uid}@test.dev`, username: `sa_${uid}`, password: PASS, acceptTerms: true })).status, 200);
  assert.equal((await B.call("/api/auth/register", { email: `sb-${uid}@test.dev`, username: `sb_${uid}`, password: PASS, acceptTerms: true })).status, 200);
  assert.equal((await adminSignIn(admin, ADMIN_TOKEN)).status, 200);
});

test("CSRF: escrituras sin origen o desde otro sitio se rechazan", async () => {
  const noOrigin = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: "x@y.co", password: "loquesea" }) });
  assert.equal(noOrigin.status, 403);
  const evil = await client().call("/api/auth/login", { identifier: "x@y.co", password: "loquesea" }, { origin: "https://evil.example" });
  assert.equal(evil.status, 403);
  const evilAdmin = await admin.call("/api/admin", { action: "settings", settings: {} }, { origin: "https://evil.example" });
  assert.equal(evilAdmin.status, 403, "el panel tampoco acepta escrituras de otro origen aunque haya sesión");
});

test("cuerpos enormes se rechazan antes de procesarlos", async () => {
  const big = JSON.stringify({ rating: 5, comment: "x".repeat(200_000) });
  const r = await A.call("/api/reviews", big);
  assert.equal(r.status, 413);
});

test("sesiones: cerrar sesión la revoca en el servidor; cookies inventadas no sirven", async () => {
  const C = client();
  await C.call("/api/auth/login", { identifier: `sa_${uid}`, password: PASS });
  const stolen = new Map(C.jar);
  assert.ok((await C.call("/api/me")).json.user);
  await C.call("/api/auth/logout", {});
  const replay = client();
  for (const [k, v] of stolen) replay.jar.set(k, v);
  assert.equal((await replay.call("/api/me")).json.user, null, "una cookie copiada antes de salir ya no vale");
  const forged = client();
  forged.jar.set([...stolen.keys()][0] ?? "ds_session", "A".repeat(43));
  assert.equal((await forged.call("/api/me")).json.user, null);
  forged.jar.set([...stolen.keys()][0] ?? "ds_session", "u_x.9999999999999.0.firma");
  assert.equal((await forged.call("/api/me")).json.user, null, "el formato antiguo firmado ya no se acepta");
});

test("panel de administración: sin sesión no hay datos; clave mala no entra", async () => {
  assert.equal((await client().call("/api/admin")).status, 403);
  assert.equal((await client().call("/api/admin", { action: "refund", code: "DS-AAAAAA", reason: "probando" })).status, 403);
  assert.equal((await A.call("/api/admin")).status, 403, "un cliente con sesión tampoco");
  // Sin cuenta, o con una cuenta normal, ni siquiera se prueba la clave (aunque sea la correcta).
  assert.equal((await client().call("/api/admin/session", { token: ADMIN_TOKEN })).status, 403, "sin cuenta no entra ni con la clave correcta");
  assert.equal((await A.call("/api/admin/session", { token: ADMIN_TOKEN })).status, 403, "una cuenta de cliente no entra ni con la clave correcta");
  // Cuenta autorizada ya con 2FA: la clave sola no basta, y un código equivocado tampoco. Queda registrado.
  const bad = client();
  await signInAccount(bad, ADMIN_EMAILS[0]);
  assert.equal((await bad.call("/api/admin/session", { token: ADMIN_TOKEN })).status, 401, "con 2FA activo, la clave del panel sola no abre");
  const wrong = String((Number(admin.otp()) + 1) % 1e6).padStart(6, "0");
  assert.equal((await bad.call("/api/admin/session", { otp: wrong })).status, 401, "código equivocado");
  assert.equal((await bad.call("/api/admin")).status, 403);
  const audit = (await admin.call("/api/admin")).json.audit;
  assert.ok(audit.some((a) => a.action === "security.admin_2fa_failed"), "el intento fallido queda registrado");
  // Acciones sensibles: sin el código de 6 dígitos se piden de nuevo (428); con un código equivocado también.
  const raw = await fetch(BASE + "/api/admin", { method: "POST", headers: { origin: BASE, "content-type": "application/json", cookie: [...admin.jar].map(([k, v]) => `${k}=${v}`).join("; ") }, body: JSON.stringify({ action: "refund", code: "DS-AAAAAA", reason: "probando sin código" }) });
  assert.equal(raw.status, 428, "un reembolso pide el código");
  assert.equal((await admin.call("/api/admin", { action: "refund", code: "DS-AAAAAA", reason: "probando", otp: wrong })).status, 428);
  // Cerrar la sesión de administración la revoca de verdad.
  const tmp = client();
  assert.equal((await adminSignIn(tmp, ADMIN_TOKEN, ADMIN_EMAILS[1])).status, 200, "la segunda cuenta autorizada también entra");
  const copy = new Map(tmp.jar);
  await fetch(BASE + "/api/admin/session", { method: "DELETE", headers: { origin: BASE, cookie: [...copy].map(([k, v]) => `${k}=${v}`).join("; ") } });
  const again = await fetch(BASE + "/api/admin", { headers: { cookie: [...copy].map(([k, v]) => `${k}=${v}`).join("; ") } });
  assert.equal(again.status, 403);
  // Cerrar la sesión de la cuenta también cierra el panel (la sesión de admin está atada a la cuenta).
  const tmp2 = client();
  assert.equal((await adminSignIn(tmp2, ADMIN_TOKEN)).status, 200);
  assert.equal((await tmp2.call("/api/admin")).status, 200);
  await tmp2.call("/api/auth/logout", {});
  assert.equal((await tmp2.call("/api/admin")).status, 403, "sin la cuenta abierta, el panel se cierra");
});

test("nadie se vuelve admin desde la página: el registro ignora el rol y las cuentas nuevas son clientes", async () => {
  const c = client();
  const r = await c.call("/api/auth/register", { email: `rol-${uid}@test.dev`, username: `rol_${uid}`, password: PASS, acceptTerms: true, role: "admin" });
  assert.equal(r.status, 200);
  const me = (await c.call("/api/me")).json.user;
  assert.equal(me.role, "customer");
  assert.equal((await c.call("/api/admin/session", { token: ADMIN_TOKEN })).status, 403);
});

test("precios y cantidades: el navegador no decide nada", async () => {
  const base = { currency: "COP", country: "CO", itemRecipient: "demo_listo" };
  const q = await A.call("/api/checkout/quote", { ...base, lines: [{ kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo", priceMinor: 1, totalMinor: 1, discountMinor: 999999 }] });
  assert.equal(q.status, 200);
  assert.equal(q.json.quote.subtotalMinor, 25000, "los campos de precio enviados se ignoran");
  assert.equal(q.json.quote.discountMinor, 0);
  for (const bad of [{ kind: "item", productKey: "blox-fruits/2x-money", quantity: 0 }, { kind: "item", productKey: "blox-fruits/2x-money", quantity: -3 }, { kind: "item", productKey: "blox-fruits/2x-money", quantity: 1e9 }, { kind: "robux", net: -1000, method: "group", recipientUsername: "demo_listo" }, { kind: "robux", net: 50, method: "group", recipientUsername: "demo_listo" }]) {
    const r = await A.call("/api/checkout/quote", { ...base, lines: [bad] });
    assert.ok([409, 422].includes(r.status), `${JSON.stringify(bad)} → ${r.status}`);
  }
  assert.equal((await A.call("/api/checkout/quote", { ...base, currency: "XXX", lines: [{ kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo" }] })).status, 422);
  // Usar la cotización de otra persona
  const steal = await B.call("/api/checkout/order", { quoteId: q.json.quote.id, paymentMethod: "nequi", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
  assert.equal(steal.status, 404);
  // Usar saldo que no existe no regala nada: el total se calcula en el servidor
  const o = await A.call("/api/checkout/order", { quoteId: q.json.quote.id, paymentMethod: "nequi", useBalance: true, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
  assert.equal(o.status, 200);
  const order = (await A.call(`/api/orders/${o.json.code}`)).json.order;
  assert.equal(order.accepted.totalMinor, 25000);
  assert.equal(order.payment, "pending", "nada se aprueba sin pago verificado");
  // Otro cliente no ve ni paga el pedido
  assert.equal((await B.call(`/api/orders/${o.json.code}`)).status, 404);
  assert.equal((await B.call(`/api/orders/${o.json.code}/pay`, {})).status, 404);
});

test("webhooks: firma falsa no cuenta y queda registrada", async () => {
  const r = await fetch(BASE + "/api/webhooks/test", { method: "POST", headers: { "content-type": "application/json", "x-ds-signature": `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}` }, body: JSON.stringify({ id: "ev_falso", type: "payment.succeeded", providerRef: "tp_x", amountMinor: 1, currency: "COP", createdAt: new Date().toISOString() }) });
  assert.equal(r.status, 400);
  for (const gw of ["wompi", "mercadopago", "dlocalgo"]) {
    const g = await fetch(BASE + `/api/webhooks/${gw}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.ok([401, 404].includes(g.status), `${gw}: ${g.status}`);
  }
});

test("un aviso del proveedor de prueba no puede pagar un pedido de otra pasarela", async (t) => {
  // Wompi está apagado en la tienda: se enciende solo durante esta prueba.
  const st = (await admin.call("/api/admin")).json.settings;
  const wompi = (on) => admin.call("/api/admin", { action: "settings", settings: { supportHours: st.supportHours, deliveredRobuxClaim: st.deliveredRobuxClaim, paymentMethods: { wompi: on } } });
  assert.equal((await wompi(true)).status, 200);
  t.after(() => wompi(false));
  const q = await A.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo" }] });
  if (!q.json.quote.methods.some((m) => m.method === "wompi" && m.available)) return t.skip("Wompi sin claves de sandbox en este servidor");
  const o = await A.call("/api/checkout/order", { quoteId: q.json.quote.id, paymentMethod: "wompi", signature: { name: "Persona De Prueba", accept: true, strokes: [[[50, 100], [200, 60], [350, 140], [500, 80]]] }, useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
  assert.equal(o.status, 200, o.text);
  const attemptRef = new URL(o.json.redirectUrl).searchParams.get("reference");
  assert.ok(attemptRef, "el intento de Wompi tiene referencia");
  // Atacante que conoce el secreto del proveedor de prueba (peor caso) firma un "pagado" para ese intento.
  const ev = { id: `ev_${crypto.randomUUID()}`, type: "payment.succeeded", providerRef: attemptRef, amountMinor: 25000, currency: "COP", createdAt: new Date().toISOString() };
  const body = JSON.stringify(ev);
  const at = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", `${TEST_SECRET}:test-provider`).update(`${at}.${body}`).digest("hex");
  const r = await fetch(BASE + "/api/webhooks/test", { method: "POST", headers: { "content-type": "application/json", "x-ds-signature": `t=${at},v1=${sig}` }, body });
  assert.equal(r.status, 422, "rechazado");
  const order = (await A.call(`/api/orders/${o.json.code}`)).json.order;
  assert.notEqual(order.payment, "paid", "el pedido sigue sin pagar");
});

test("XSS: lo que escribe un cliente se muestra como texto, nunca como código", async () => {
  const payload = `<img src=x onerror=alert(1)><script>alert("xss")</script> reseña de prueba`;
  const C = client();
  await C.call("/api/auth/register", { email: `sx-${uid}@test.dev`, username: `sx_${uid}`, password: PASS, acceptTerms: true });
  assert.equal((await C.call("/api/reviews", { rating: 5, comment: payload })).status, 200);
  const data = (await admin.call("/api/admin")).json;
  const rv = data.reviews.find((r) => r.comment === payload);
  assert.ok(rv);
  assert.equal((await admin.call("/api/admin", { action: "review", id: rv.id, status: "approved" })).status, 200);
  const html = (await client().call("/resenas")).text;
  assert.ok(!html.includes("<script>alert(\"xss\")</script>"), "sin script sin escapar");
  assert.ok(!html.includes("<img src=x onerror"), "sin etiqueta sin escapar");
  assert.ok(html.includes("&lt;script&gt;") || html.includes("\\u003cscript"), "aparece escapado");
  await admin.call("/api/admin", { action: "review", id: rv.id, status: "rejected" });
});

test("cabeceras de seguridad en las páginas", async () => {
  const r = await fetch(BASE + "/");
  const csp = r.headers.get("content-security-policy") ?? "";
  assert.match(csp, /script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(!r.headers.get("x-powered-by"));
  const r2 = await fetch(BASE + "/");
  assert.notEqual(r2.headers.get("content-security-policy"), csp, "nonce distinto en cada petición");
});

test("anti-robots: si el campo trampa viene lleno, no se crea la cuenta ni se envía nada", async () => {
  const c = client();
  const r = await c.call("/api/auth/register", { email: `bot-${uid}@test.dev`, username: `bot_${uid}`, password: PASS, acceptTerms: true, website: "http://spam.example" });
  assert.equal(r.status, 400);
  assert.equal((await c.call("/api/me")).json.user, null, "no quedó con sesión");
  assert.equal((await c.call("/api/auth/forgot", { email: `sa-${uid}@test.dev`, website: "x" })).status, 400);
  const weak = await c.call("/api/auth/register", { email: `debil-${uid}@test.dev`, username: `debil_${uid}`, password: "Roblox2026!", acceptTerms: true });
  assert.equal(weak.status, 422, "contraseña común con números al final");
});

test("datos personales: cada quien descarga solo lo suyo y puede eliminar su cuenta", async () => {
  const c = client();
  const email = `borrar-${uid}@test.dev`;
  assert.equal((await c.call("/api/auth/register", { email, username: `borrar_${uid}`, password: PASS, acceptTerms: true })).status, 200);
  const exp = await c.call("/api/me/export");
  assert.equal(exp.status, 200);
  assert.equal(exp.json.cuenta.correo, email);
  assert.ok(!exp.text.includes("scrypt$"), "la descarga no incluye la huella de la contraseña");
  assert.ok(!exp.text.includes(`sa-${uid}@test.dev`), "no trae datos de otras cuentas");
  assert.equal((await client().call("/api/me/export")).status, 401, "sin sesión no hay descarga");
  assert.equal((await c.call("/api/me/delete", { confirm: "ELIMINAR", password: "otra-clave-equivocada" })).status, 403, "pide la contraseña correcta");
  assert.equal((await c.call("/api/me/delete", { confirm: "eliminar", password: PASS })).status, 422);
  assert.equal((await c.call("/api/me/delete", { confirm: "ELIMINAR", password: PASS })).status, 200);
  assert.equal((await c.call("/api/me")).json.user, null, "la sesión se cerró");
  assert.equal((await client().call("/api/auth/login", { identifier: email, password: PASS })).status, 401, "ya no se puede entrar");
  // El correo queda libre para una cuenta nueva.
  assert.equal((await client().call("/api/auth/register", { email, username: `nuevo_${uid}`, password: PASS, acceptTerms: true })).status, 200);
});

test("cerrar sesión en los demás dispositivos: el otro queda fuera y este sigue dentro", async () => {
  const email = `multi-${uid}@test.dev`;
  const phone = client();
  assert.equal((await phone.call("/api/auth/register", { email, username: `multi_${uid}`, password: PASS, acceptTerms: true })).status, 200);
  const laptop = client();
  assert.equal((await laptop.call("/api/auth/login", { identifier: email, password: PASS })).status, 200);
  const r = await laptop.call("/api/me/sessions", {});
  assert.equal(r.status, 200);
  assert.ok(r.json.closed >= 1);
  assert.equal((await phone.call("/api/me")).json.user, null, "el otro dispositivo quedó fuera");
  assert.equal((await laptop.call("/api/me")).json.user.email, email, "este sigue dentro");
});
