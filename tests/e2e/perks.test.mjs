// Referidos, membresía y reseñas contra el servidor en marcha (ROBLOX_GATEWAY=mock npm run dev).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { ADMIN_EMAILS, adminSignIn, signInAccount } from "./adminLogin.mjs";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? readFileSync(".env.local", "utf8").match(/^ADMIN_TOKEN=(.+)$/m)?.[1];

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
      jar.set(kv.slice(0, i), kv.slice(i + 1));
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
const admin = client();
const register = (c, name) => c.call("/api/auth/register", { email: `${name}-${uid}@test.dev`, username: `${name}_${uid}`, password: PASS, acceptTerms: true });

async function buy(c, lines, extra = {}) {
  const q = await c.call("/api/checkout/quote", { currency: "COP", country: "CO", lines, ...extra });
  assert.equal(q.status, 200, q.text);
  const o = await c.call("/api/checkout/order", { quoteId: q.json.quote.id, paymentMethod: "nequi", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
  assert.equal(o.status, 200, o.text);
  const ref = o.json.redirectUrl.split("/").pop();
  const paid = await c.call(`/api/test-provider/${ref}`, { outcome: "succeeded" });
  assert.equal(paid.status, 200, paid.text);
  return { quote: q.json.quote, code: o.json.code };
}

async function deliverAll(code) {
  const data = (await admin.call("/api/admin")).json;
  for (const q of data.queue.filter((x) => x.code === code)) {
    if (q.status === "queued") await admin.call("/api/admin", { action: "fulfillment", code, lineId: q.lineId, step: "start" });
    const r = await admin.call("/api/admin", { action: "fulfillment", code, lineId: q.lineId, step: "deliver", note: "Prueba: entregado" });
    assert.equal(r.status, 200, r.text);
  }
}

before(async () => {
  const s = await adminSignIn(admin, ADMIN_TOKEN);
  assert.equal(s.status, 200, "login admin");
});

test("referidos: enlace, descuento del amigo en su primera compra y comisión al entregar", async () => {
  const A = client();
  assert.equal((await register(A, "ref")).status, 200);
  const code = (await A.call("/api/referrals/code", {})).json.code;
  assert.match(code, /^[A-Z0-9]{4,16}$/);

  const B = client();
  const visit = await B.call(`/r/${code}`);
  assert.equal(visit.status, 303);
  assert.ok(B.jar.get("ds_ref"), "el enlace guarda el código");
  assert.equal((await register(B, "amigo")).status, 200);

  const lines = [{ kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo" }];
  const first = await buy(B, lines);
  assert.equal(first.quote.discountReason, "referral");
  assert.equal(first.quote.discountMinor, Math.floor((first.quote.subtotalMinor * (Date.now() < Date.parse("2027-01-07T05:00:00Z") ? 1000 : 500)) / 10000), "descuento de amigo en la primera compra (10 % hasta el 6 de enero)");

  let panel = (await A.call("/api/referrals/panel")).json;
  assert.equal(panel.stats.invited, 1);
  const paid = first.quote.subtotalMinor - first.quote.discountMinor;
  assert.equal(panel.stats.pendingMinor, Math.floor((paid * 500) / 10000), "comisión pendiente del 5 %");
  assert.equal(panel.stats.availableMinor, 0);
  await deliverAll(first.code);
  panel = (await A.call("/api/referrals/panel")).json;
  assert.equal(panel.stats.availableMinor, Math.floor((paid * 500) / 10000), "disponible al entregar");
  assert.ok(panel.ranking.some((x) => x.you) || panel.stats.position != null, "aparece en el ranking");

  const second = await B.call("/api/checkout/quote", { currency: "COP", country: "CO", lines });
  assert.equal(second.json.quote.discountMinor, 0, "el descuento es solo la primera compra");
  assert.equal((await A.call("/api/referrals/apply", { code })).status, 409, "no puede usar su propio código");
  assert.equal((await B.call("/api/referrals/apply", { code })).status, 409, "ya tiene código");
  const C = client();
  await register(C, "otro");
  assert.equal((await C.call("/api/referrals/apply", { code: "NOEXISTE99" })).status, 404);
  assert.equal((await C.call("/api/referrals/apply", { code })).status, 200, "se puede aplicar a mano antes de comprar");
});

test("membresía: primer mes 8.000, activa al pagar, cupón de bienvenida y renovación a 14.900", async () => {
  const M = client();
  await register(M, "plus");
  let info = (await M.call("/api/membership")).json;
  assert.equal(info.prices.monthly, 8000);
  assert.equal(info.state, null);
  const mixed = await M.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "membership", plan: "monthly" }, { kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo" }] });
  assert.equal(mixed.status, 422, "la membresía va sola");
  const sub = await buy(M, [{ kind: "membership", plan: "monthly" }]);
  assert.equal(sub.quote.subtotalMinor, 8000);
  info = (await M.call("/api/membership")).json;
  assert.equal(info.state.active, true);
  assert.equal(info.prices.monthly, 14900, "el primer mes rebajado es una sola vez");
  const order = (await M.call(`/api/orders/${sub.code}`)).json.order;
  assert.ok(order.lines.every((l) => l.fulfillment === "delivered"), "se activa sin pasar por la cola");

  const goods = await buy(M, [{ kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo" }]);
  assert.equal(goods.quote.discountReason, "member_welcome");
  assert.equal(goods.quote.discountMinor, Math.floor((goods.quote.subtotalMinor * 500) / 10000));
  const queue = (await admin.call("/api/admin")).json.queue;
  assert.equal(queue.find((q) => q.code === goods.code)?.priority, true, "prioridad en la cola");
  const next = await M.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo" }] });
  assert.equal(next.json.quote.discountMinor, 0, "el cupón de bienvenida es de un solo uso");
  await deliverAll(goods.code);
  const me = (await M.call("/api/me")).json.summary;
  const paid = goods.quote.subtotalMinor - goods.quote.discountMinor;
  assert.equal(me.wallet.money.find((m) => m.unit === "COP").available, Math.floor((paid * 100) / 10000) + Math.floor((paid * info.rules.cashbackBonusBps) / 10000), "1 % + el extra de Plus");
});

test("reseñas: general una vez al mes, verificada por pedido y moderadas", async () => {
  const R = client();
  assert.equal((await R.call("/api/reviews", { rating: 5, comment: "Muy buena tienda, todo claro." })).status, 401);
  await register(R, "resena");
  const ok = await R.call("/api/reviews", { rating: 5, comment: "Muy buena tienda, todo claro." });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.verified, false);
  assert.equal((await R.call("/api/reviews", { rating: 4, comment: "Otra reseña general seguida." })).status, 409);
  assert.equal((await R.call("/api/reviews", { orderCode: "DS-ZZZZZZ", rating: 4, comment: "Pedido que no es mío." })).status, 404);
  const pub = (await R.call("/api/reviews")).json.items;
  assert.ok(!pub.some((r) => r.comment === "Muy buena tienda, todo claro."), "pendiente de moderación: no se publica");
  assert.ok(pub.every((r) => !("userId" in r)), "nunca se publica el autor");
  const page = await R.call("/resenas");
  assert.equal(page.status, 200);
});

test("niveles: suben con pedidos completados y solo vale el beneficio del nivel actual", async () => {
  const C = client();
  assert.equal((await register(C, "nivel")).status, 200);
  const item = [{ kind: "item", productKey: "blox-fruits/fast-boats", quantity: 1 }];
  let w = (await C.call("/api/me")).json.summary.wallet;
  assert.equal(w.level.name, "Bronce");
  assert.equal(w.level.bonusBps, 0, "Bronce no da beneficio");
  // Un pedido pagado sin entregar no cuenta.
  const pend = await buy(C, item, { itemRecipient: "demo_listo" });
  w = (await C.call("/api/me")).json.summary.wallet;
  assert.equal(w.level.completed, 0);
  await deliverAll(pend.code);
  for (let i = 0; i < 2; i++) await deliverAll((await buy(C, item, { itemRecipient: "demo_listo" })).code);
  w = (await C.call("/api/me")).json.summary.wallet;
  assert.equal(w.level.completed, 3);
  assert.equal(w.level.name, "Plata");
  assert.equal(w.level.bonusBps, 25);
  assert.equal(w.level.next, "Oro");
  assert.equal(w.level.ordersToNext, 5);
  // El cuarto pedido ya recibe el extra de Plata (1 % base + 0,25 %).
  const fourth = await buy(C, item, { itemRecipient: "demo_listo" });
  const order = (await C.call(`/api/orders/${fourth.code}`)).json.order;
  const cb = order.rewards.find((r) => r.kind === "cashback");
  assert.equal(cb.amount, Math.floor((order.accepted.totalMinor * 125) / 10_000));
});

test("transferencia directa: el cliente avisa, el equipo aprueba o rechaza; nadie más la toca", async () => {
  const C = client();
  assert.equal((await register(C, "transf")).status, 200);
  const other = client();
  assert.equal((await register(other, "ajeno")).status, 200);
  const order = async () => {
    const q = await C.call("/api/checkout/quote", { currency: "COP", country: "CO", itemRecipient: "demo_listo", lines: [{ kind: "item", productKey: "blox-fruits/fast-boats", quantity: 1 }] });
    const m = q.json.quote.methods.find((x) => x.method === "transferencia");
    assert.ok(m?.available, "el método aparece en Colombia");
    assert.equal(m.feeMinor, 0, "sin comisión");
    const o = await C.call("/api/checkout/order", { quoteId: q.json.quote.id, paymentMethod: "transferencia", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
    assert.equal(o.status, 200, o.text);
    assert.match(o.json.redirectUrl, /^\/pago\/transferencia\/tr_/);
    return { code: o.json.code, ref: o.json.redirectUrl.split("/").pop() };
  };
  const a = await order();
  // Otra cuenta no puede avisar ni ver la transferencia.
  assert.equal((await other.call(`/api/transfers/${a.ref}`, { reference: "M123456", payer: "Intruso", bank: "Nequi" })).status, 404);
  const claim = await C.call(`/api/transfers/${a.ref}`, { reference: "M123456", payer: "Laura 310", bank: "Nequi" });
  assert.equal(claim.status, 200, claim.text);
  let o = (await C.call(`/api/orders/${a.code}`)).json.order;
  assert.equal(o.payment, "pending", "avisar no marca como pagado");
  assert.equal(o.transferInReview, true);
  assert.equal((await C.call(`/api/orders/${a.code}/cancel`, {})).status, 409, "una transferencia avisada no se cancela sola");
  const list = (await admin.call("/api/admin")).json.transfers;
  assert.ok(list.some((t) => t.ref === a.ref && t.claim?.reference === "M123456"));
  const ok = await admin.call("/api/admin", { action: "transfer", ref: a.ref, decision: "approve" });
  assert.equal(ok.status, 200, ok.text);
  o = (await C.call(`/api/orders/${a.code}`)).json.order;
  assert.equal(o.payment, "paid");
  assert.equal(o.status, "queued", "pasa a la cola de entrega");
  assert.equal((await admin.call("/api/admin", { action: "transfer", ref: a.ref, decision: "approve" })).status, 409, "no se aprueba dos veces");

  const b = await order();
  assert.equal((await admin.call("/api/admin", { action: "transfer", ref: b.ref, decision: "reject" })).status, 422, "rechazar exige motivo");
  const no = await admin.call("/api/admin", { action: "transfer", ref: b.ref, decision: "reject", reason: "No llegó ningún ingreso por ese valor" });
  assert.equal(no.status, 200, no.text);
  o = (await C.call(`/api/orders/${b.code}`)).json.order;
  assert.equal(o.payment, "failed");
  assert.equal(o.attempts[0].rejection, "No llegó ningún ingreso por ese valor");
  // Un pedido sin avisar todavía se puede cancelar.
  const c = await order();
  assert.equal((await C.call(`/api/orders/${c.code}/cancel`, {})).status, 200);
});

test("binance pay manual: en USDT, sin comisión; el cliente avisa con el ID de la orden y el equipo aprueba", async () => {
  const C = client();
  assert.equal((await register(C, "binan")).status, 200);
  const usdt = await C.call("/api/checkout/quote", { currency: "USDT", country: "GL", lines: [{ kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo" }] });
  assert.equal(usdt.status, 200, usdt.text);
  const methods = usdt.json.quote.methods.filter((x) => x.method === "binance");
  assert.equal(methods.length, 1, "Binance aparece una sola vez (pago manual, no el simulado)");
  assert.ok(methods[0].available, "en la demostración usa el Pay ID de ejemplo");
  assert.equal(methods[0].feeMinor, 0, "sin comisión");
  assert.ok(!usdt.json.quote.methods.some((x) => x.method === "transferencia"), "la transferencia en COP no aparece en USDT");
  const cop = await C.call("/api/checkout/quote", { currency: "COP", country: "CO", itemRecipient: "demo_listo", lines: [{ kind: "item", productKey: "blox-fruits/fast-boats", quantity: 1 }] });
  assert.ok(!cop.json.quote.methods.some((x) => x.method === "binance"), "Binance no aparece en COP");

  const o = await C.call("/api/checkout/order", { quoteId: usdt.json.quote.id, paymentMethod: "binance", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
  assert.equal(o.status, 200, o.text);
  assert.match(o.json.redirectUrl, /^\/pago\/transferencia\/tr_/);
  const ref = o.json.redirectUrl.split("/").pop();
  const page = await C.call(o.json.redirectUrl);
  assert.equal(page.status, 200);
  assert.match(page.text, /Binance Pay/);
  assert.doesNotMatch(page.text, /300 000 0000/, "no muestra las cuentas en pesos");
  const claim = await C.call(`/api/transfers/${ref}`, { reference: "312345678901234567", payer: "User-1a2b3", bank: "Binance" });
  assert.equal(claim.status, 200, claim.text);
  const ok = await admin.call("/api/admin", { action: "transfer", ref, decision: "approve" });
  assert.equal(ok.status, 200, ok.text);
  const done = (await C.call(`/api/orders/${o.json.code}`)).json.order;
  assert.equal(done.payment, "paid");
  assert.equal(done.currency, "USDT");
});

test("compra por Grupo: solo con 14 días en el grupo; Gamepass no lo exige", async () => {
  const C = client();
  assert.equal((await C.call("/api/robux/group", { userId: 9000002 })).status, 401, "consultar exige sesión");
  assert.equal((await register(C, "grupo")).status, 200);
  const quote = (recipientUsername) => C.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "robux", net: 200, method: "group", recipientUsername }] });
  const nuevo = await quote("demo_cliente"); // entró hace 3 días
  assert.equal(nuevo.status, 409, nuevo.text);
  assert.equal(nuevo.json.error, "group_wait");
  assert.match(nuevo.json.message, /14 días/);
  const fuera = await quote("demo_sinpase"); // no está en el grupo
  assert.equal(fuera.json.error, "group_join", fuera.text);
  const caido = await quote("demo_caido");
  assert.equal(caido.status, 503, "si Roblox no responde, no se vende");
  assert.equal((await quote("demo_listo")).status, 200, "con 30 días sí puede");
  const est = async (userId) => (await C.call("/api/robux/group", { userId })).json.group;
  assert.equal((await est(9000002)).status, "ready");
  assert.equal((await est(9000001)).daysLeft, 11);
  assert.equal((await est(9000003)).status, "not_member");
});

test("código DUSSETSCHRISTMAS: 5 % en una compra; no se repite ni aplica a la membresía", async () => {
  const C = client();
  assert.equal((await register(C, "navid")).status, 200);
  const lines = [{ kind: "robux", net: 1000, method: "group", recipientUsername: "demo_listo" }];
  const bad = await C.call("/api/checkout/quote", { currency: "COP", country: "CO", lines, promoCode: "NOEXISTE" });
  assert.equal(bad.status, 422);
  assert.equal(bad.json.error, "promoCode");
  const plus = await C.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "membership", plan: "monthly" }], promoCode: "DUSSETSCHRISTMAS" });
  assert.equal(plus.status, 422, "la membresía no lleva el código");
  const first = await buy(C, lines, { promoCode: "dussetschristmas" });
  assert.equal(first.quote.discountReason, "promo");
  assert.equal(first.quote.promoCode, "DUSSETSCHRISTMAS");
  assert.equal(first.quote.discountMinor, Math.floor(first.quote.subtotalMinor * 0.05));
  const again = await C.call("/api/checkout/quote", { currency: "COP", country: "CO", lines, promoCode: "DUSSETSCHRISTMAS" });
  assert.equal(again.status, 422, again.text);
  assert.match(again.json.message, /Ya usaste/);
});

test("pagos: pausa de emergencia, revisión de pedidos grandes y tope de pedidos sin pagar", async () => {
  const rules = (await admin.call("/api/admin")).json.settings.payments;
  const C = client();
  assert.equal((await register(C, "segur")).status, 200);
  const item = (key) => [{ kind: "item", productKey: key, quantity: 1 }];
  const quote = async (key = "blox-fruits/fast-boats") => (await C.call("/api/checkout/quote", { currency: "COP", country: "CO", itemRecipient: "demo_listo", lines: item(key) })).json.quote;
  const place = async (q) => C.call("/api/checkout/order", { quoteId: q.id, paymentMethod: "nequi", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
  // 1) Pausa: nadie puede hacer pedidos; al reanudar, sí.
  assert.equal((await admin.call("/api/admin", { action: "payments", payments: { ...rules, paused: true, pausedReason: "Mantenimiento de prueba" } })).status, 200);
  assert.equal((await C.call("/api/catalog")).json.settings.paymentsPaused, "Mantenimiento de prueba");
  const blocked = await place(await quote());
  assert.equal(blocked.status, 503);
  assert.match(blocked.json.message, /Mantenimiento de prueba/);
  assert.equal((await admin.call("/api/admin", { action: "payments", payments: { ...rules, paused: false } })).status, 200);
  // 2) Pedido grande: queda marcado para revisar antes de entregar.
  await admin.call("/api/admin", { action: "payments", payments: { ...rules, paused: false, reviewAboveRobux: 1000 } });
  const big = await buy(C, item("blox-fruits/dragon"), { itemRecipient: "demo_listo" });
  const q = (await admin.call("/api/admin")).json.queue.find((x) => x.code === big.code);
  assert.match(q.review, /Monto alto/);
  await admin.call("/api/admin", { action: "payments", payments: { ...rules, paused: false } });
  // 3) Tope de pedidos sin pagar por cuenta.
  for (let i = 0; i < rules.maxUnpaidPerDay; i++) assert.equal((await place(await quote())).status, 200);
  const extra = await place(await quote());
  assert.equal(extra.status, 429, "con demasiados pedidos sin pagar no se crean más");
});

test("fotos de la entrega: solo las sube el equipo y solo las ve el dueño, ya entregado", async () => {
  const sharp = (await import("sharp")).default;
  const png = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#08f" } }).png().withExif({ IFD0: { Copyright: "secreto-exif" } }).toBuffer();
  const C = client(), other = client();
  assert.equal((await register(C, "fotos")).status, 200);
  assert.equal((await register(other, "mirón".normalize("NFD").replace(/[^a-z]/g, ""))).status, 200);
  const { code } = await buy(C, [{ kind: "item", productKey: "blox-fruits/fast-boats", quantity: 1 }], { itemRecipient: "demo_listo" });
  const q = (await admin.call("/api/admin")).json.queue.find((x) => x.code === code);
  const upload = async (c, bytes, origin = BASE) => {
    const body = new FormData();
    body.set("code", code);
    body.set("lineId", q.lineId);
    body.set("photo", new Blob([bytes], { type: "image/png" }), "foto.png");
    const r = await fetch(`${BASE}/api/admin/evidence`, { method: "POST", body, headers: { origin, cookie: [...c.jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const see = (c, id) => fetch(`${BASE}/api/orders/${code}/photos/${id}`, { headers: { cookie: [...c.jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
  const step = (s) => admin.call("/api/admin", { action: "fulfillment", code, lineId: q.lineId, step: s });

  assert.equal((await upload(C, png)).status, 403, "el cliente no sube fotos");
  assert.equal((await upload(admin, png, "https://otro.example")).status, 403, "otro origen no sube fotos");
  assert.equal((await upload(admin, Buffer.from("<script>alert(1)</script>"))).status, 422, "no es una imagen");
  await step("start");
  assert.equal((await step("deliver")).status, 422, "sin nota ni foto no se entrega");
  const up = await upload(admin, png);
  assert.equal(up.status, 200, JSON.stringify(up.json?.message));
  const { id } = up.json.data.queue.find((x) => x.code === code).line.photos[0];
  assert.equal((await see(C, id)).status, 404, "antes de entregar el cliente no la ve");
  assert.equal((await see(admin, id)).status, 200);
  assert.equal((await step("deliver")).status, 200, "con foto basta");

  const mine = await see(C, id);
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get("content-type"), "image/webp");
  assert.ok(!Buffer.from(await mine.arrayBuffer()).includes("secreto-exif"), "sin metadatos");
  assert.equal((await see(other, id)).status, 404, "otra cuenta no la ve");
  assert.equal((await see(client(), id)).status, 404, "sin sesión no se ve");
  assert.equal((await see(C, "..%2F..%2Fdb")).status, 404);
  assert.equal((await C.call(`/api/orders/${code}`)).json.order.lines[0].photos.length, 1);
  for (let i = 0; i < 5; i++) assert.equal((await upload(admin, png)).status, 200);
  assert.equal((await upload(admin, png)).status, 409, "máximo 6");
  const del = await fetch(`${BASE}/api/admin/evidence`, { method: "DELETE", headers: { origin: BASE, "content-type": "application/json", cookie: [...admin.jar].map(([k, v]) => `${k}=${v}`).join("; ") }, body: JSON.stringify({ code, lineId: q.lineId, id }) });
  assert.equal(del.status, 200);
  assert.equal((await see(C, id)).status, 404, "quitada");
});

test("contracargos: titular y aceptación obligatorios, límite a clientes nuevos, pruebas solo para el equipo y bloqueo", async (t) => {
  // PayPal está apagado en la tienda: se enciende solo durante esta prueba, como medio simulado con riesgo.
  const st = (await admin.call("/api/admin")).json.settings;
  const paypal = (on) => admin.call("/api/admin", { action: "settings", settings: { supportHours: st.supportHours, deliveredRobuxClaim: st.deliveredRobuxClaim, paymentMethods: { paypal: on } } });
  assert.equal((await paypal(true)).status, 200);
  t.after(() => paypal(false));
  const C = client();
  assert.equal((await register(C, "firma")).status, 200);
  const quote = async (net) => (await C.call("/api/checkout/quote", { currency: "USD", country: "GL", lines: [{ kind: "robux", net, method: "group", recipientUsername: "demo_listo" }] })).json.quote;
  const signature = { name: "Persona De Prueba", accept: true };
  const place = (q, sig) => C.call("/api/checkout/order", { quoteId: q.id, paymentMethod: "paypal", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID(), signature: sig });

  // 1) El límite de clientes nuevos se avisa en la cotización y el servidor lo exige.
  const big = await quote(5000);
  assert.equal(big.methods.find((m) => m.method === "paypal").available, false);
  assert.equal((await place(big, signature)).status, 409);

  // 2) Sin aceptar (o sin la casilla, o sin apellido) no hay pedido.
  const q = await quote(1000);
  assert.equal(q.methods.find((m) => m.method === "paypal").needsSignature, true);
  assert.equal((await place(q, null)).status, 422);
  assert.equal((await place(q, { ...signature, accept: false })).status, 422);
  assert.equal((await place(q, { ...signature, name: "Persona" })).status, 422);
  const o = await place(q, signature);
  assert.equal(o.status, 200, o.text);
  // Dos cotizaciones abiertas no se saltan el límite: ya van 1.000 y otros 1.500 lo pasan.
  assert.equal((await place(await quote(1500), signature)).status, 409);
  const code = o.json.code;
  assert.equal((await C.call(`/api/test-provider/${o.json.redirectUrl.split("/").pop()}`, { outcome: "succeeded" })).status, 200);

  // 3) Comprobante para el dueño; pruebas (con IP) solo para el equipo.
  const receipt = await C.call(`/cuenta/pedidos/${code}/comprobante`);
  assert.match(receipt.text, /Persona De Prueba/);
  assert.ok(!receipt.text.includes("Dirección IP"));
  const other = client();
  await register(other, "curioso");
  assert.ok(!(await other.call(`/cuenta/pedidos/${code}/comprobante`)).text.includes("Persona De Prueba"));
  assert.ok(!(await C.call(`/admin/pruebas/${code}`)).text.includes("Persona De Prueba"));
  assert.match((await admin.call(`/admin/pruebas/${code}`)).text, /Dirección IP/);
  // El cliente nunca recibe su IP ni los trazos en los datos del pedido.
  assert.ok(!(await C.call(`/api/orders/${code}`)).text.includes("strokes"));

  // 4) Queda para revisar; con contracargo no se entrega, no se reembolsa y el cliente no puede comprar.
  const line = (await admin.call("/api/admin")).json.queue.find((x) => x.code === code);
  assert.match(line.review, /contracargos/);
  assert.equal((await C.call("/api/admin", { action: "chargeback", code, note: "intento del cliente" })).status, 403);
  assert.equal((await admin.call("/api/admin", { action: "chargeback", code, note: "Aviso de prueba" })).status, 200);
  assert.equal((await admin.call("/api/admin", { action: "fulfillment", code, lineId: line.lineId, step: "start" })).status, 409);
  const again = await C.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "robux", net: 500, method: "group", recipientUsername: "demo_listo" }] });
  assert.equal(again.status, 403);
  assert.ok(!(await C.call(`/api/orders/${code}`)).text.includes("Aviso de prueba"), "la nota interna no la ve el cliente");

  // 5) Otra cuenta que entrega al mismo usuario de Roblox no puede usar ese medio; al ganar la disputa, sí.
  const same = async () => (await other.call("/api/checkout/quote", { currency: "USD", country: "GL", lines: [{ kind: "robux", net: 500, method: "group", recipientUsername: "demo_listo" }] })).json.quote.methods.find((m) => m.method === "paypal").available;
  assert.equal(await same(), false);
  assert.equal((await admin.call("/api/admin", { action: "chargebackResult", code, result: "won" })).status, 200);
  assert.equal(await same(), true);
  const uidC = (await admin.call("/api/admin")).json.crm.customers.find((x) => x.name === `firma_${uid}`).id;
  assert.equal((await admin.call("/api/admin", { action: "blockUser", userId: uidC, blocked: false })).status, 200);
  assert.ok((await quote(500)).id);
});

test("métodos de pago: solo transferencia directa y Binance", async () => {
  const on = Object.fromEntries((await admin.call("/api/admin")).json.paymentMethods.map((m) => [m.id, m.enabled]));
  for (const id of ["paypal", "wompi", "mercadopago", "dlocalgo", "dlocalgo_cash", "dlocalgo_card"]) assert.equal(on[id], false, id);
  for (const id of ["transferencia", "binance"]) assert.equal(on[id], true, id);
});

test("tarjeta: en todos los países de dLocal Go menos Perú, que conserva transferencia y efectivo", async () => {
  const pm = (await admin.call("/api/admin")).json.paymentMethods;
  const of = (id) => pm.find((m) => m.id === id).countries;
  assert.deepEqual([...of("dlocalgo_card")].sort(), ["AR", "BR", "CL", "CO", "MX"]);
  for (const id of ["dlocalgo", "dlocalgo_cash"]) assert.ok(of(id).includes("PE"), id);
});

test("venta por fuera: crea el cliente con foto, suma en Finanzas una sola vez y se puede quitar", async () => {
  const get = async () => (await admin.call("/api/admin")).json;
  const before = await get();
  const acc = before.finance.settings.accounts[0];
  const cashOf = (d) => d.finance.summary.partners.find((p) => p.id === "gerard").cash;
  const today = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  const sale = { key: crypto.randomUUID(), username: "demo_grupo", robux: 1000, product: "", cop: 25_600, method: "Nequi", partner: "gerard", date: today, account: { id: acc.id, left: 1795 } };
  const post = (s) => admin.call("/api/admin", { action: "externalSale", sale: s });
  assert.equal((await client().call("/api/admin", { action: "externalSale", sale })).status, 403);
  assert.equal((await post({ ...sale, key: crypto.randomUUID(), robux: 0 })).status, 422, "sin Robux ni producto");
  assert.equal((await post({ ...sale, key: crypto.randomUUID(), date: "2099-01-01" })).status, 422, "fecha futura");
  const seen = async () => (await client().call("/api/activity")).json.items.filter((i) => i.user === "de*****" && i.amount === 1000 && i.method === "gamepass" && !i.demo).length;
  const seenBefore = await seen();
  assert.equal((await post(sale)).status, 200);
  assert.equal((await post(sale)).status, 200, "enviar dos veces no duplica");
  const d = await get();
  assert.equal(cashOf(d) - cashOf(before), 25_600);
  assert.equal(d.finance.sales.total - before.finance.sales.total, 25_600);
  assert.equal(d.finance.sales.robuxSold - before.finance.sales.robuxSold, 1000);
  assert.equal(d.finance.settings.accounts[0].balance, 1795);
  const c = d.crm.customers.find((x) => x.orders.some((o) => o.externalId === `ext_${sale.key}`));
  assert.ok(c.roblox.includes("demo_grupo"));
  assert.equal(await seen(), seenBefore + 1, "sale en las últimas compras, con el usuario tapado");
  assert.match(c.avatar, /^\/api\/roblox\/avatar\/\d+$/);
  if (c.external) assert.equal((await admin.call("/api/admin", { action: "crmNote", userId: c.id, note: "Compra por Instagram", tags: [] })).status, 200);
  // Una reseña sin pedido se verifica solo uniéndola a una venta registrada; al quitar la venta pierde el sello.
  const author = client();
  assert.equal((await register(author, "verif")).status, 200);
  const comment = `Compré por Instagram y llegó bien ${uid}`;
  assert.equal((await author.call("/api/reviews", { orderCode: null, rating: 5, comment })).status, 200);
  const rid = (await get()).reviews.find((r) => r.comment === comment).id;
  await admin.call("/api/admin", { action: "review", id: rid, status: "approved" });
  const pub = async () => (await client().call("/api/reviews")).json.items.find((r) => r.id === rid);
  assert.equal((await pub()).verified, false);
  assert.equal((await admin.call("/api/admin", { action: "reviewPurchase", id: rid, saleId: "ext_no-existe" })).status, 404);
  assert.equal((await admin.call("/api/admin", { action: "reviewPurchase", id: rid, saleId: `ext_${sale.key}` })).status, 200);
  assert.equal((await pub()).verified, true);
  assert.equal((await pub()).externalSaleId, undefined, "la venta no se publica");
  if (c.external) {
    const people = (await get()).crm.customers;
    const own = people.find((x) => x.orders.some((o) => o.externalId === `ext_${sale.key}`));
    assert.equal(own.name, `verif_${uid}`, "la compra pasa a la ficha de quien escribió la reseña");
    assert.ok(!people.some((x) => x.id === c.id), "ya no hay una ficha aparte");
  }
  const mine = (await author.call("/api/me")).json.summary;
  assert.deepEqual([mine.totals.orders, mine.totals.delivered, mine.stats.robux, mine.wallet.level.completed], [1, 1, 1000, 1], "el cliente ve su compra por fuera");
  assert.deepEqual(Object.keys(mine.outside[0]).sort(), ["at", "cop", "id", "method", "recipient", "robux", "what"], "sin datos internos");
  assert.match((await author.call("/cuenta/pedidos")).text, /Comprado por fuera de la página/);
  assert.equal((await admin.call("/api/admin", { action: "externalSaleRemove", id: `ext_${sale.key}` })).status, 200);
  assert.equal((await pub()).verified, false);
  assert.equal((await author.call("/api/me")).json.summary.totals.orders, 0, "sin la venta, desaparece de su cuenta");
  await admin.call("/api/admin", { action: "review", id: rid, status: "rejected" });
  const end = await get();
  assert.equal(await seen(), seenBefore, "al quitarla desaparece de la página");
  assert.equal(cashOf(end), cashOf(before));
  assert.equal(end.finance.sales.total, before.finance.sales.total);
  // Se deja la cuenta como estaba.
  await admin.call("/api/admin", { action: "finance", finance: before.finance.settings });
});

test("pedidos anteriores: suben el nivel del cliente sin tocar Finanzas", async () => {
  const get = async () => (await admin.call("/api/admin")).json;
  const buyer = client();
  assert.equal((await register(buyer, "prior")).status, 200);
  const before = await get();
  const id = before.crm.customers.find((x) => x.name === `prior_${uid}`).id;
  const set = (who, count) => who.call("/api/admin", { action: "priorOrders", userId: id, count });
  const level = async () => (await buyer.call("/api/me")).json.summary.wallet.level;
  assert.equal((await set(buyer, 3)).status, 403, "solo el equipo");
  assert.equal((await set(admin, -1)).status, 422);
  assert.equal((await set(admin, 2)).status, 200);
  assert.deepEqual([(await level()).name, (await level()).completed], ["Bronce", 2]);
  assert.equal((await set(admin, 3)).status, 200);
  assert.deepEqual([(await level()).name, (await level()).completed], ["Plata", 3]);
  const d = await get();
  const c = d.crm.customers.find((x) => x.id === id);
  assert.deepEqual([c.level, c.priorOrders, c.paidOrders, c.spentCop], ["Plata", 3, 0, 0]);
  assert.deepEqual(d.finance.sales, before.finance.sales, "Finanzas queda igual");
  assert.equal((await set(admin, 0)).status, 200);
  assert.equal((await level()).name, "Bronce");
});

test("venta por fuera: costo y reparto, al registrarla o después, y se deshace al quitarla", async () => {
  const get = async () => (await admin.call("/api/admin")).json;
  const cash = (d, id) => d.finance.summary.partners.find((p) => p.id === id).cash;
  const start = await get();
  const today = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  const sale = (extra) => ({ key: crypto.randomUUID(), username: "demo_grupo", robux: 5000, product: "", cop: 130_000, method: "Nequi", partner: "gerard", date: today, announce: false, ...extra });
  const split = { cost: 87_000, paidBy: "gabo", half: true, settled: true };
  const one = sale({ split });
  assert.equal((await admin.call("/api/admin", { action: "externalSale", sale: one })).status, 200);
  let d = await get();
  assert.equal(cash(d, "gerard") - cash(start, "gerard"), 21_500);
  assert.equal(cash(d, "gabo") - cash(start, "gabo"), 21_500);
  assert.equal(d.finance.sales.profit - start.finance.sales.profit, 43_000);
  assert.equal(d.finance.settings.debts.length, start.finance.settings.debts.length, "sin deuda");
  // Después de registrada, y dejando la parte como deuda.
  const two = sale();
  await admin.call("/api/admin", { action: "externalSale", sale: two });
  const later = (s) => admin.call("/api/admin", { action: "externalSaleSplit", id: `ext_${two.key}`, split: s });
  assert.equal((await client().call("/api/admin", { action: "externalSaleSplit", id: `ext_${two.key}`, split })).status, 403);
  assert.equal((await later({ ...split, settled: false })).status, 200);
  assert.equal((await later(split)).status, 409, "no se anota dos veces");
  d = await get();
  assert.equal(d.finance.settings.debts.at(-1).amount, 108_500);
  for (const s of [one, two]) assert.equal((await admin.call("/api/admin", { action: "externalSaleRemove", id: `ext_${s.key}` })).status, 200);
  const end = await get();
  for (const p of ["gerard", "gabo"]) assert.equal(cash(end, p), cash(start, p), p);
  assert.deepEqual(end.finance.settings.debts, start.finance.settings.debts);
});

test("visitas: se suman por país, sin contar al equipo ni aceptar otros orígenes", async () => {
  const mx = async () => (await admin.call("/api/admin")).json.visits.ranges["1"].find((r) => r.country === "MX")?.visit ?? 0;
  const before = await mx();
  const body = { step: "visit", tz: "America/Mexico_City" };
  assert.equal((await client().call("/api/visit", body)).status, 200);
  assert.equal((await admin.call("/api/visit", body)).status, 200);
  assert.equal(await mx(), before + 1, "la del panel no cuenta");
  assert.equal((await client().call("/api/visit", { step: "otro", tz: "" })).status, 422);
  assert.equal((await fetch(`${BASE}/api/visit`, { method: "POST", headers: { origin: "https://otro.example", "content-type": "application/json" }, body: JSON.stringify(body) })).status, 403);
});
