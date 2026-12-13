import { sessionSecret } from "../config.ts";
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { AttemptRef, CreatePaymentInput, PaymentProvider, ProviderEvent, ProviderMethod, ProviderPaymentStatus } from "./provider.ts";
import { DEMO_METHOD_IDS } from "../domain/catalogSeed.ts";
import { commerceEnabled } from "../errors.ts";
import type { CurrencyCode } from "../domain/money.ts";
import type { CountryCode, PaymentMethodId } from "../domain/catalogSeed.ts";
import { readDb } from "../store.ts";

// Adaptador de PRUEBA. No mueve dinero. Simula una pasarela externa con su propio estado (archivo aparte)
// y webhooks firmados con HMAC-SHA256, para probar idempotencia, firmas, importes y eventos fuera de orden.
// La página /pago/prueba/[ref] hace de "checkout del proveedor".

const STATE_FILE = path.resolve(/*turbopackIgnore: true*/ process.cwd(), ".data/test-provider.json");
const TOLERANCE_SEC = 300;

interface SandboxPayment {
  ref: string;
  attemptId: string;
  orderCode: string;
  amountMinor: number;
  currency: CurrencyCode;
  method: PaymentMethodId;
  status: ProviderPaymentStatus;
  expiresAt: string;
  returnUrl: string;
  refunds: Array<{ id: string; amountMinor: number }>;
}

let queue: Promise<unknown> = Promise.resolve();
async function load(): Promise<Record<string, SandboxPayment>> {
  try {
    return JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}
function mutate<T>(fn: (s: Record<string, SandboxPayment>) => T): Promise<T> {
  const run = queue.then(async () => {
    const s = await load();
    const r = fn(s);
    await fs.mkdir(path.dirname(STATE_FILE), { recursive: true });
    await fs.writeFile(STATE_FILE, JSON.stringify(s), "utf8");
    return r;
  });
  queue = run.catch(() => undefined);
  return run;
}

export function testWebhookSecret(): string {
  // Propio si existe; si no, derivado de SESSION_SECRET, que en producción no admite valores de ejemplo.
  const own = process.env.PAYMENT_TEST_WEBHOOK_SECRET;
  const s = own && own.length >= 32 ? own : sessionSecret();
  return `${s}:test-provider`;
}

export function signTestEvent(body: string, at = Math.floor(Date.now() / 1000)): string {
  const sig = createHmac("sha256", testWebhookSecret()).update(`${at}.${body}`).digest("hex");
  return `t=${at},v1=${sig}`;
}

export const testProvider: PaymentProvider & {
  verifyWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent | null>;
  getPaymentStatus(ref: string): Promise<{ status: string; amountMinor: number; currency: string } | null>;
  sandbox(ref: string): Promise<SandboxPayment | null>;
  settle(ref: string, outcome: "succeeded" | "failed" | "expired"): Promise<ProviderEvent | null>;
  eventFor(ref: string, type: ProviderEvent["type"], amountOverride?: number): Promise<ProviderEvent | null>;
} = {
  id: "test",
  live: false,
  methods: DEMO_METHOD_IDS,
  // Solo existe en la demostración: con comercio real no se ofrece.
  chargesRealMoney: () => false,
  configured: () => !commerceEnabled(),

  async listMethods({ country, currency }: { country: CountryCode; currency: CurrencyCode; amountMinor: number }): Promise<ProviderMethod[]> {
    const db = await readDb();
    return db.paymentMethods
      .filter((m) => m.enabled && DEMO_METHOD_IDS.includes(m.id))
      .map((m) => {
        if (!m.countries.includes(country)) return { method: m.id, name: m.name, available: false, reason: "No disponible en tu país" };
        if (!m.currencies.includes(currency)) {
          return { method: m.id, name: m.name, available: false, reason: `Cobra en ${m.currencies.join("/")}; Dussets aún no publica precios en esa moneda` };
        }
        return { method: m.id, name: `${m.name} (simulado)`, available: true };
      });
  },

  async quoteFees(method, amountMinor) {
    const db = await readDb();
    const f = db.settings.paymentFees[method] ?? { bps: 0, fixedMinor: 0 };
    return { feeMinor: Math.ceil((amountMinor * f.bps) / 10_000) + f.fixedMinor };
  },

  async createPayment(input: CreatePaymentInput) {
    const ref = `tp_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
    await mutate((s) => {
      s[ref] = { ref, attemptId: input.attemptId, orderCode: input.orderCode, amountMinor: input.amountMinor, currency: input.currency, method: input.method, status: "pending", expiresAt: input.expiresAt, returnUrl: input.returnUrl, refunds: [] };
    });
    return { providerRef: ref, redirectUrl: `/pago/prueba/${ref}` };
  },

  async getPaymentStatus(ref: string) {
    const s = await load();
    const p = s[ref];
    if (!p) return null;
    const status = p.status === "pending" && Date.parse(p.expiresAt) < Date.now() ? "expired" : p.status;
    return { status, amountMinor: p.amountMinor, currency: p.currency };
  },

  async handleWebhook(rawBody, headers) {
    const ev = await this.verifyWebhook(rawBody, headers);
    return ev ? [ev] : null;
  },

  async verifyWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent | null> {
    const header = headers.get("x-ds-signature") ?? "";
    const m = header.match(/^t=(\d+),v1=([a-f0-9]{64})$/);
    if (!m) return null;
    const at = Number(m[1]);
    if (Math.abs(Date.now() / 1000 - at) > TOLERANCE_SEC) return null;
    const expected = createHmac("sha256", testWebhookSecret()).update(`${at}.${rawBody}`).digest("hex");
    const a = Buffer.from(m[2]!, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const ev = JSON.parse(rawBody) as ProviderEvent;
      return typeof ev.id === "string" && typeof ev.providerRef === "string" ? ev : null;
    } catch {
      return null;
    }
  },

  async refund(attempt: AttemptRef) {
    const ref = attempt.providerRef;
    const amountMinor = attempt.amountMinor;
    const id = `tr_${crypto.randomUUID().slice(0, 12)}`;
    const ok = await mutate((s) => {
      const p = s[ref];
      if (!p || p.status !== "succeeded") return false;
      p.refunds.push({ id, amountMinor });
      return true;
    });
    return { refundId: id, status: ok ? "succeeded" : "failed" };
  },

  async sandbox(ref) {
    return (await load())[ref] ?? null;
  },

  async settle(ref, outcome) {
    const changed = await mutate((s) => {
      const p = s[ref];
      if (!p || p.status !== "pending") return false;
      p.status = outcome;
      return true;
    });
    if (!changed) return null;
    return this.eventFor(ref, outcome === "succeeded" ? "payment.succeeded" : outcome === "failed" ? "payment.failed" : "payment.expired");
  },

  async eventFor(ref, type, amountOverride) {
    const p = (await load())[ref];
    if (!p) return null;
    return { id: `ev_${crypto.randomUUID()}`, type, providerRef: ref, amountMinor: amountOverride ?? p.amountMinor, currency: p.currency, createdAt: new Date().toISOString() };
  },
};


