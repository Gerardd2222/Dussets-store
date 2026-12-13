// Firmas de las pasarelas: funciones puras, sin "server-only", para probarlas con node --test.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Comparación en tiempo constante de dos cadenas hexadecimales. */
export function safeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b) || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a.toLowerCase(), "hex"), Buffer.from(b.toLowerCase(), "hex"));
}

// ── Wompi ──
export function wompiIntegritySignature(reference: string, amountInCents: number, currency: string, secret: string, expirationTime?: string): string {
  return createHash("sha256").update(`${reference}${amountInCents}${currency}${expirationTime ?? ""}${secret}`).digest("hex");
}

export interface WompiEvent {
  event: string;
  data: { transaction?: Record<string, unknown> & { id: string; status: string; amount_in_cents: number; currency: string; reference: string } };
  environment?: string;
  signature?: { checksum?: string; properties?: string[] };
  timestamp?: number;
  sent_at?: string;
}

/** Checksum de un evento de Wompi: SHA-256(valores de properties + timestamp + secreto de eventos). */
export function wompiEventChecksum(event: WompiEvent, secret: string): string | null {
  const props = event.signature?.properties;
  if (!Array.isArray(props) || event.timestamp == null) return null;
  const values = props
    .map((path) => path.split(".").reduce<unknown>((acc, k) => (acc == null ? undefined : (acc as Record<string, unknown>)[k]), event.data))
    .map((v) => (v == null ? "" : String(v)))
    .join("");
  return createHash("sha256").update(`${values}${event.timestamp}${secret}`).digest("hex");
}

// ── Mercado Pago ──
export const MP_TOLERANCE_SEC = 300;

/** Plantilla firmada por Mercado Pago. El id va en minúsculas si es alfanumérico. */
export function mpSignatureManifest(dataId: string, requestId: string, ts: string): string {
  return `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
}

export function mpVerifySignature(header: string | null, requestId: string | null, dataId: string | null, key: string, nowSec = Date.now() / 1000): boolean {
  if (!header || !requestId || !dataId || !key) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=").map((x) => x.trim()) as [string, string]));
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1 || !/^\d+$/.test(ts)) return false;
  // MP envía ts en segundos; algunos entornos lo envían en milisegundos.
  const tsSec = ts.length > 11 ? Number(ts) / 1000 : Number(ts);
  if (Math.abs(nowSec - tsSec) > MP_TOLERANCE_SEC) return false;
  const expected = createHmac("sha256", key).update(mpSignatureManifest(dataId, requestId, ts)).digest("hex");
  return safeEqualHex(expected, v1);
}

// ── dLocal Go ──
export function dlocalgoSignature(rawBody: string, key: string, secret: string): string {
  return createHmac("sha256", secret).update(key + rawBody).digest("hex");
}

/** Lee la firma de "V2-HMAC-SHA256, Signature: <hex>". */
export function dlocalgoVerify(header: string | null, rawBody: string, key: string, secret: string): boolean {
  if (!header || !key || !secret) return false;
  const m = header.match(/^V2-HMAC-SHA256,\s*Signature:\s*([0-9a-f]{64})$/i);
  if (!m) return false;
  return safeEqualHex(dlocalgoSignature(rawBody, key, secret), m[1]!);
}
