"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FlaskConical, Check, X, Clock, Copy, ShieldAlert, KeyRound } from "lucide-react";
import { apiFetch } from "@/features/store/StoreProvider";
import { Money } from "@/components/ui/Money";
import type { CurrencyCode } from "@/server/domain/money";

type Outcome = "succeeded" | "failed" | "expired";
type Scenario = "normal" | "duplicate" | "wrong_amount" | "bad_signature";

export function TestPayment({ payment }: { payment: { ref: string; orderCode: string; amountMinor: number; currency: CurrencyCode; method: string; status: string; expiresAt: string } }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const run = async (outcome: Outcome, scenario: Scenario = "normal") => {
    setBusy(true);
    try {
      const r = await apiFetch<{ webhook: { status: number; body: { outcome: string; detail: string } }; duplicate: { status: number; body: { outcome: string } } | null }>(`/api/test-provider/${payment.ref}`, { outcome, scenario });
      setLog((l) => [
        `Webhook ${scenario}: HTTP ${r.webhook.status} · ${r.webhook.body.outcome ?? JSON.stringify(r.webhook.body)}${r.webhook.body.detail ? ` (${r.webhook.body.detail})` : ""}`,
        ...(r.duplicate ? [`Webhook repetido: HTTP ${r.duplicate.status} · ${r.duplicate.body.outcome}`] : []),
        ...l,
      ]);
      if (scenario === "normal" && outcome !== "failed") setTimeout(() => router.push(`/cuenta/pedidos/${payment.orderCode}`), 900);
    } catch (e) {
      setLog((l) => [(e as Error).message, ...l]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="testpay card">
      <p className="tag tag--demo"><FlaskConical size={13} aria-hidden="true" /> Proveedor de pagos de prueba</p>
      <h1>Pago de prueba</h1>
      <p className="muted">Esta página simula la pasarela. No se cobra dinero. El resultado llega a Dussets como un webhook firmado, igual que con un proveedor real; volver a la tienda no confirma nada por sí solo.</p>
      <dl className="testpay__dl">
        <div><dt>Pedido</dt><dd>{payment.orderCode}</dd></div>
        <div><dt>Método</dt><dd>{payment.method}</dd></div>
        <div><dt>Importe</dt><dd><Money minor={payment.amountMinor} currency={payment.currency} /></dd></div>
        <div><dt>Estado en el proveedor</dt><dd>{payment.status}</dd></div>
        <div><dt>Vence</dt><dd>{new Date(payment.expiresAt).toLocaleString("es-CO")}</dd></div>
      </dl>
      <div className="btn-row">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => run("succeeded")}><Check size={16} aria-hidden="true" /> Aprobar pago</button>
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => run("failed")}><X size={16} aria-hidden="true" /> Rechazar</button>
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => run("expired")}><Clock size={16} aria-hidden="true" /> Dejar vencer</button>
      </div>
      <details className="testpay__adv">
        <summary>Escenarios de robustez</summary>
        <div className="btn-row">
          <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => run("succeeded", "duplicate")}><Copy size={14} aria-hidden="true" /> Aprobar y repetir el webhook</button>
          <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => run("succeeded", "wrong_amount")}><ShieldAlert size={14} aria-hidden="true" /> Webhook con importe alterado</button>
          <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => run("succeeded", "bad_signature")}><KeyRound size={14} aria-hidden="true" /> Webhook con firma inválida</button>
        </div>
      </details>
      {log.length > 0 && <ul className="testpay__log" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
      <button type="button" className="link-btn" onClick={() => router.push(`/cuenta/pedidos/${payment.orderCode}`)}>Volver a mi pedido</button>
    </div>
  );
}
