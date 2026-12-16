// Pruebas de recorridos completos contra el servidor en marcha (no componentes aislados).
//
// Requisitos: servidor con la simulación de Roblox y el proveedor de pagos de prueba:
//   ROBLOX_GATEWAY=mock npm run dev
//   BASE_URL=http://localhost:3000 npm run test:e2e
//
// Cubre los criterios de aceptación: cálculo 70/30, pase bloqueado, verificación en servidor,
// invalidación, fallos de Roblox, saltarse la verificación, webhooks (firma, importe, duplicado,
// fuera de orden), permisos, saldo/cashback/reembolso y el asistente.

import { test, before } from "node:test";
import assert from "node:assert/strict";
import { ADMIN_EMAILS, adminSignIn, signInAccount } from "./adminLogin.mjs";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? readFileSync(".env.local", "utf8").match(/^ADMIN_TOKEN=(.+)$/m)?.[1];

function client() {
  const jar = new Map();
  const call = async (path, body, extraHeaders = {}) => {
    const headers = { origin: BASE, ...extraHeaders };
    if (body !== undefined && typeof body !== "string") headers["content-type"] = "application/json";
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(BASE + path, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, json, text };
  };
  return {
    call,
    async login(email) {
      const r = await call("/api/auth/code", { email });
      assert.equal(r.status, 200, r.text);
      assert.match(r.json.demoCode, /^\d{6}$/);
      const v = await call("/api/auth/verify", { email, code: r.json.demoCode });
      assert.equal(v.status, 200, v.text);
    },
  };
}

const uid = Date.now().toString(36);
const A = client();
const B = client();
const admin = client();

before(async () => {
  const r = await fetch(BASE + "/api/games").catch(() => null);
  assert.ok(r?.ok, `El servidor no responde en ${BASE}`);
  await A.login(`a-${uid}@test.dev`);
  await B.login(`b-${uid}@test.dev`);
  const s = await adminSignIn(admin, ADMIN_TOKEN);
  assert.equal(s.status, 200, "login admin");
  const probe = await A.call("/api/robux/recipient", { username: "demo_cliente" });
  assert.equal(probe.status, 200, "Arranca el servidor con ROBLOX_GATEWAY=mock");
  // Estado inicial conocido: el pase simulado de demo_cliente vale 9 R$ (aplicando la propagación).
  await A.call("/api/robux/mock-price", { passId: 5000001, price: 9 });
  for (let i = 0; i < 2; i++) await A.call("/api/robux/verify", { recipientUserId: probe.json.recipient.userId, net: 20000, pass: 5000001 });
});

// 1. Búsqueda y catálogo
test("búsqueda encuentra juegos y productos; filtros por categoría con contador real", async () => {
  const s = await A.call("/api/search?q=fruit%20storage");
  assert.ok(s.json.items.some((h) => h.href === "/juegos/blox-fruits/1-fruit-storage"));
  const empty = await A.call("/api/search?q=zzzzqqq");
  assert.equal(empty.json.items.length, 0);
  const g = await A.call("/api/games/blox-fruits");
  // 46 importados + "2x Boss Drops", pase nuevo agregado desde la API oficial de Roblox.
  assert.equal(g.json.game.productCount, 47);
  const cats = Object.fromEntries(g.json.game.categories.map((c) => [c.id, c.count]));
  assert.deepEqual(cats, { "frutas-permanentes": 34, gamepasses: 8, "boosts-y-productos": 5 });
  const boss = g.json.products.find((p) => p.name === "2x Boss Drops");
  assert.equal(boss.priceMinor, 350 * 25, "pase nuevo: precio oficial × 25");
  // Cada producto trae su propia imagen (la importada o el ícono oficial del pase nuevo)
  for (const p of g.json.products) assert.match(p.image, new RegExp(`^/catalog/blox-fruits/${p.slug}\\.(webp|png)$`));
  // En otras monedas el ítem cuesta lo mismo que 1.000 Robux por Grupo (ya no queda sin precio).
  const mx = await A.call("/api/games/blox-fruits?currency=MXN");
  assert.equal(mx.json.products.find((p) => p.name === "Dragon").priceMinor, 70840, "5.000 R$ × 141,67 MXN por 1.000, redondeado a 0,10");
  assert.ok(mx.json.products.every((p) => p.priceMinor != null));
  // Precio = el mayor entre el precio oficial y el costo al regalar, × 25 COP por Robux
  const buddha = g.json.products.find((p) => p.name === "Buddha");
  assert.equal(buddha.priceMinor, 1650 * 25, "sin precio oficial usa el costo al regalar");
  const boost = g.json.products.find((p) => p.name === "EXP Boost (15 Mins)");
  assert.equal(boost.giftRobux, 30);
  assert.equal(boost.priceMinor, 750, "cuesta más al regalar: 30 R$ × 25");
  assert.equal(g.json.products.find((p) => p.name === "Dragon").priceMinor, 125000);
});

// 3. Cálculo
test("20.000 netos -> pase de 28.572 con 70/30; el presupuesto no supera lo escrito", async () => {
  const r = await A.call("/api/robux/calc", { method: "gamepass", currency: "COP", by: "robux", value: 20000 });
  assert.equal(r.json.quote.gross, 28572);
  const b = await A.call("/api/robux/calc", { method: "gamepass", currency: "COP", by: "budget", value: 99999 });
  assert.ok(b.json.quote.totalMinor <= 99999);
  const small = await A.call("/api/robux/calc", { method: "group", currency: "COP", by: "robux", value: 150 });
  assert.equal(small.status, 422);
});

let rec;
let passId;
// 4. Pase de 9 frente a 28.572
test("un pase que vale 9 sigue bloqueado aunque se pulse verificar muchas veces", async () => {
  rec = (await A.call("/api/robux/recipient", { username: "demo_cliente" })).json.recipient;
  const found = await A.call("/api/robux/passes", { recipientUserId: rec.userId, net: 20000 });
  assert.equal(found.json.required, 28572);
  passId = found.json.passes[0].passId;
  for (let i = 0; i < 4; i++) {
    const v = await A.call("/api/robux/verify", { recipientUserId: rec.userId, net: 20000, pass: passId });
    assert.equal(v.json.status, "invalid");
    assert.deepEqual(v.json.problems, ["price_too_low"]);
    assert.equal(v.json.observed, 9);
    assert.equal(v.json.managedPricing, "unverified");
  }
});

let validVerification;
// 7 + 5. Propagación y pase correcto
test("tras cambiar el precio, Roblox tarda en reflejarlo; luego la verificación es válida", async () => {
  await A.call("/api/robux/mock-price", { passId, price: 28572 });
  const first = await A.call("/api/robux/verify", { recipientUserId: rec.userId, net: 20000, pass: passId });
  assert.equal(first.json.status, "invalid", "la primera lectura aún ve el precio anterior");
  const second = await A.call("/api/robux/verify", { recipientUserId: rec.userId, net: 20000, pass: `https://www.roblox.com/game-pass/${passId}/x` });
  assert.equal(second.json.status, "valid", second.text);
  assert.equal(second.json.pass.experienceName != null, true);
  validVerification = second.json.verificationId;
});

test("pases ajenos, de grupo o fuera de venta no habilitan 'Usar este pase'", async () => {
  const grupo = (await A.call("/api/robux/recipient", { username: "demo_grupo" })).json.recipient;
  const g = await A.call("/api/robux/verify", { recipientUserId: grupo.userId, net: 1000, pass: 5000004 });
  assert.deepEqual(g.json.problems, ["group_owned"]);
  const ajeno = await A.call("/api/robux/verify", { recipientUserId: grupo.userId, net: 1000, pass: 5000002 });
  assert.ok(ajeno.json.problems.includes("not_owner"));
  const oculto = (await A.call("/api/robux/recipient", { username: "demo_noventa" })).json.recipient;
  const n = await A.call("/api/robux/verify", { recipientUserId: oculto.userId, net: 1000, pass: 5000005 });
  assert.ok(n.json.problems.includes("not_for_sale"));
  const sin = (await A.call("/api/robux/recipient", { username: "demo_sinpase" })).json.recipient;
  const none = await A.call("/api/robux/passes", { recipientUserId: sin.userId, net: 1000 });
  assert.equal(none.json.passes.length, 0);
});

test("429 y errores de Roblox dan un estado explícito, nunca un éxito", async () => {
  const lim = (await A.call("/api/robux/recipient", { username: "demo_limite" })).json.recipient;
  const r = await A.call("/api/robux/passes", { recipientUserId: lim.userId, net: 1000 });
  assert.equal(r.status, 503);
  assert.equal(r.json.error, "roblox_unavailable");
  assert.equal(r.json.retryAfter, 30);
  const down = (await A.call("/api/robux/recipient", { username: "demo_caido" })).json.recipient;
  const d = await A.call("/api/robux/passes", { recipientUserId: down.userId, net: 1000 });
  assert.equal(d.status, 503);
});

// 6 + 8. Invalidación y saltarse la verificación
test("cambiar la cantidad o el destinatario invalida la verificación; el navegador no la puede fabricar", async () => {
  const base = { currency: "COP", country: "CO" };
  const changedNet = await A.call("/api/checkout/quote", { ...base, lines: [{ kind: "robux", net: 19999, method: "gamepass", recipientUsername: "demo_cliente", passId, verificationId: validVerification }] });
  assert.equal(changedNet.status, 409);
  const changedUser = await A.call("/api/checkout/quote", { ...base, lines: [{ kind: "robux", net: 20000, method: "gamepass", recipientUsername: "demo_listo", passId, verificationId: validVerification }] });
  assert.equal(changedUser.status, 409);
  const fake = await A.call("/api/checkout/quote", { ...base, lines: [{ kind: "robux", net: 20000, method: "gamepass", recipientUsername: "demo_cliente", passId, verificationId: "pv_inventado" }] });
  assert.equal(fake.status, 409);
  const stolen = await B.call("/api/checkout/quote", { ...base, lines: [{ kind: "robux", net: 20000, method: "gamepass", recipientUsername: "demo_cliente", passId, verificationId: validVerification }] });
  assert.equal(stolen.status, 403, "la verificación de otra cuenta no sirve");
  // Sin sesión no hay cotización
  const anon = await client().call("/api/checkout/quote", { ...base, lines: [{ kind: "item", productKey: "blox-fruits/2x-money", quantity: 1 }], itemRecipient: "demo_listo" });
  assert.equal(anon.status, 401);
});

let order;
let ref;
test("el total lo calcula el servidor; el pedido es idempotente", async () => {
  const q = await A.call("/api/checkout/quote", {
    currency: "COP",
    country: "CO",
    itemRecipient: "demo_listo",
    // Lo que el navegador mande como precio se ignora (no existe ese campo)
    lines: [
      { kind: "robux", net: 20000, method: "gamepass", recipientUsername: "demo_cliente", passId, verificationId: validVerification, priceMinor: 1 },
      { kind: "item", productKey: "blox-fruits/2x-money", quantity: 1, priceMinor: 1 },
    ],
  });
  assert.equal(q.status, 200, q.text);
  assert.equal(q.json.quote.subtotalMinor, 520000 + 11250, "Gamepass desde 2.000 Robux: 26 por Robux");
  const key = crypto.randomUUID();
  const body = { quoteId: q.json.quote.id, paymentMethod: "nequi", useBalance: false, acceptTerms: true, idempotencyKey: key };
  const o1 = await A.call("/api/checkout/order", body);
  assert.equal(o1.status, 200, o1.text);
  const o2 = await A.call("/api/checkout/order", body);
  assert.equal(o2.json.code, o1.json.code, "misma clave, mismo pedido");
  order = o1.json.code;
  ref = o1.json.redirectUrl.split("/").pop();
  // La misma verificación no sirve para un segundo pedido
  const again = await A.call("/api/checkout/quote", { currency: "COP", country: "CO", lines: [{ kind: "robux", net: 20000, method: "gamepass", recipientUsername: "demo_cliente", passId, verificationId: validVerification }] });
  assert.equal(again.status, 409);
});

// 10. Permisos
test("otra cuenta no puede leer el pedido ni pagarlo", async () => {
  assert.equal((await B.call(`/api/orders/${order}`)).status, 404);
  assert.equal((await B.call(`/api/orders/${order}/pay`, {})).status, 404);
  assert.equal((await A.call(`/api/orders/${order}`)).status, 200);
});

// 9. Webhooks
test("firma inválida, importe alterado, duplicado y evento fuera de orden no cobran ni entregan dos veces", async () => {
  const bad = await A.call(`/api/test-provider/${ref}`, { outcome: "succeeded", scenario: "bad_signature" });
  assert.equal(bad.json.webhook.status, 400);
  // Firma inválida: el proveedor "aprobó", pero Dussets no lo da por pagado sin un webhook válido
  let o = (await A.call(`/api/orders/${order}`)).json.order;
  assert.equal(o.payment, "pending");
  const wrong = await A.call(`/api/test-provider/${ref}`, { outcome: "succeeded", scenario: "wrong_amount" });
  assert.equal(wrong.json.webhook.body.outcome, "rejected");
  o = (await A.call(`/api/orders/${order}`)).json.order;
  assert.equal(o.payment, "pending");
  const dup = await A.call(`/api/test-provider/${ref}`, { outcome: "succeeded", scenario: "duplicate" });
  assert.equal(dup.json.webhook.body.outcome, "applied");
  assert.equal(dup.json.duplicate.body.outcome, "duplicate");
  o = (await A.call(`/api/orders/${order}`)).json.order;
  assert.equal(o.payment, "paid");
  assert.equal(o.history.filter((h) => h.area === "payment" && h.status === "paid").length, 1);
  assert.ok(o.lines.every((l) => l.fulfillment === "queued"));
  // Un "fallido" que llega tarde no deshace el pago
  const late = await A.call(`/api/test-provider/${ref}`, { outcome: "failed" });
  assert.equal(late.json.webhook.body.outcome, "ignored_stale");
  o = (await A.call(`/api/orders/${order}`)).json.order;
  assert.equal(o.payment, "paid");
  const adminData = (await admin.call("/api/admin")).json;
  assert.equal(adminData.queue.filter((q) => q.code === order).length, 2, "una entrega por línea");
});

// 6 + 7. Revalidación antes de entregar
test("si el cliente cambia el pase después de pagar, la entrega pasa a 'requiere acción' sin cobrar otra vez", async () => {
  await A.call("/api/robux/mock-price", { passId, price: 9 });
  await A.call("/api/robux/verify", { recipientUserId: rec.userId, net: 20000, pass: passId }); // propagación
  const data = (await admin.call("/api/admin")).json;
  const robuxLine = data.queue.find((q) => q.code === order && q.line.robux);
  const r = await admin.call("/api/admin", { action: "fulfillment", code: order, lineId: robuxLine.lineId, step: "start" });
  assert.equal(r.json.result.status, "requires_action");
  let o = (await A.call(`/api/orders/${order}`)).json.order;
  assert.equal(o.status, "requires_action");
  assert.equal(o.payment, "paid");
  // El cliente corrige el pase: nueva verificación, mismo pedido
  await A.call("/api/robux/mock-price", { passId, price: 28572 });
  await A.call("/api/robux/verify", { recipientUserId: rec.userId, net: 20000, pass: passId });
  const v = await A.call("/api/robux/verify", { recipientUserId: rec.userId, net: 20000, pass: passId });
  assert.equal(v.json.status, "valid");
  const fix = await A.call(`/api/orders/${order}/fix-pass`, { lineId: robuxLine.lineId, verificationId: v.json.verificationId });
  assert.equal(fix.status, 200, fix.text);
  o = (await A.call(`/api/orders/${order}`)).json.order;
  assert.equal(o.lines.find((l) => l.id === robuxLine.lineId).fulfillment, "queued");
  assert.equal(o.attempts.length, 1, "sin un segundo cobro");
});

// 11. Beneficios y reembolso
test("cashback se otorga una vez al entregar y se revierte al reembolsar; sin doble conteo", async () => {
  const data = (await admin.call("/api/admin")).json;
  for (const q of data.queue.filter((x) => x.code === order)) {
    if (q.status === "queued") await admin.call("/api/admin", { action: "fulfillment", code: order, lineId: q.lineId, step: "start" });
    const noEvidence = await admin.call("/api/admin", { action: "fulfillment", code: order, lineId: q.lineId, step: "deliver" });
    assert.equal(noEvidence.status, 422, "entregar exige evidencia");
    const ok = await admin.call("/api/admin", { action: "fulfillment", code: order, lineId: q.lineId, step: "deliver", note: "Prueba: entregado" });
    assert.equal(ok.status, 200, ok.text);
  }
  let me = (await A.call("/api/me")).json.summary;
  const cop = () => me.wallet.money.find((m) => m.unit === "COP");
  const paid = 520000 + 11250;
  assert.equal(cop().available, Math.floor((paid * 100) / 10000), "1 % de cashback, una sola vez");
  // Un evento repetido no vuelve a sumar
  await A.call(`/api/test-provider/${ref}`, { outcome: "succeeded", scenario: "duplicate" });
  me = (await A.call("/api/me")).json.summary;
  assert.equal(cop().available, Math.floor((paid * 100) / 10000));
  const refund = await admin.call("/api/admin", { action: "refund", code: order, reason: "Prueba de reembolso" });
  assert.equal(refund.status, 200, refund.text);
  me = (await A.call("/api/me")).json.summary;
  assert.equal(cop().available, 0, "el cashback se revierte");
  assert.equal(me.wallet.xp.available, 0, "la XP también");
  const again = await admin.call("/api/admin", { action: "refund", code: order, reason: "Segundo intento" });
  assert.equal(again.status, 409);
  const o = (await A.call(`/api/orders/${order}`)).json.order;
  assert.equal(o.payment, "refunded");
});

test("un pago pendiente se retoma sin crear otro pedido", async () => {
  const q = await A.call("/api/checkout/quote", { currency: "COP", country: "CO", itemRecipient: "demo_listo", lines: [{ kind: "item", productKey: "blox-fruits/fast-boats", quantity: 1 }] });
  const o = await A.call("/api/checkout/order", { quoteId: q.json.quote.id, paymentMethod: "bancolombia", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
  const r1 = await A.call(`/api/orders/${o.json.code}/pay`, {});
  assert.equal(r1.json.code, o.json.code);
  assert.equal(r1.json.redirectUrl, o.json.redirectUrl, "mismo intento activo");
  const fail = await A.call(`/api/test-provider/${o.json.redirectUrl.split("/").pop()}`, { outcome: "failed" });
  assert.equal(fail.json.webhook.body.outcome, "applied");
  const r2 = await A.call(`/api/orders/${o.json.code}/pay`, {});
  assert.equal(r2.json.code, o.json.code);
  assert.notEqual(r2.json.redirectUrl, o.json.redirectUrl, "nuevo intento, mismo pedido");
  const notes = (await A.call("/api/notifications")).json.items;
  assert.ok(notes.some((n) => n.id === `${o.json.code}:pay` && n.cta === "Pagar"));
});

test("un pedido sin pagar se cancela y ya no se puede pagar", async () => {
  const q = await A.call("/api/checkout/quote", { currency: "COP", country: "CO", itemRecipient: "demo_listo", lines: [{ kind: "item", productKey: "blox-fruits/fast-boats", quantity: 1 }] });
  const o = await A.call("/api/checkout/order", { quoteId: q.json.quote.id, paymentMethod: "bancolombia", useBalance: false, acceptTerms: true, idempotencyKey: crypto.randomUUID() });
  const other = await B.call(`/api/orders/${o.json.code}/cancel`, {});
  assert.equal(other.status, 404, "otra cuenta no puede cancelarlo");
  const c = await A.call(`/api/orders/${o.json.code}/cancel`, {});
  assert.equal(c.status, 200, c.text);
  const after = (await A.call(`/api/orders/${o.json.code}`)).json.order;
  assert.equal(after.status, "cancelled");
  const pay = await A.call(`/api/orders/${o.json.code}/pay`, {});
  assert.equal(pay.status, 409, "no se retoma un pedido cancelado");
});

// 12. Asistente
test("el asistente usa datos reales y no muestra pedidos de otra cuenta", async () => {
  const mine = await A.call("/api/assistant", { text: `¿Cómo va mi pedido ${order}?` });
  assert.match(mine.json.conversation.messages.at(-1).text, /Reembolsado|reembols/i);
  const theirs = await B.call("/api/assistant", { text: `estado de ${order}` });
  assert.match(theirs.json.conversation.messages.at(-1).text, /No encuentro el pedido/);
  assert.doesNotMatch(theirs.json.conversation.messages.at(-1).text, /Reembols|Total/, "no filtra datos del pedido de otra cuenta");
  const latest = await A.call("/api/assistant", { text: "¿Cómo va mi pedido?" });
  assert.match(latest.json.conversation.messages.at(-1).text, /DS-[A-Z0-9]{6}/, "sin código, resume su pedido más reciente");
  const pw = await A.call("/api/assistant", { text: "me pidieron la contraseña de roblox" });
  assert.match(pw.json.conversation.messages.at(-1).text, /Nunca te pediremos/);
  const calc = await A.call("/api/assistant", { text: "cuánto cuestan 1000 robux por gamepass" });
  assert.match(calc.json.conversation.messages.at(-1).text, /27\.000/);
  const conv = (await B.call("/api/assistant")).json.conversations;
  assert.ok(conv.every((c) => c.userId !== mine.json.conversation.userId), "B no ve conversaciones de A");
  const esc = await A.call("/api/assistant/escalate", { conversationId: mine.json.conversation.id });
  assert.equal(esc.json.conversation.mode, "human");
  // Elegir "Hablar con una persona" antes de escribir: la conversación nace con el equipo y el bot no responde.
  const direct = await A.call("/api/assistant", { text: "Necesito ayuda con mi pago", human: true });
  assert.equal(direct.json.conversation.mode, "human");
  assert.ok(!direct.json.conversation.messages.some((m) => m.role === "assistant"), "el asistente no responde por encima del equipo");
  const disc = await A.call("/api/assistant", { text: "tienen discord?" });
  assert.match(disc.json.conversation.messages.at(-1).text, /discord\.gg\//);
});

test("las escrituras exigen el mismo origen", async () => {
  const r = await fetch(BASE + "/api/robux/calc", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}" });
  assert.equal(r.status, 403);
});
