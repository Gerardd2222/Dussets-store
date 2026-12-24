"use client";

import { ShieldCheck } from "lucide-react";
import { isFullName, SIGNATURE_STATEMENTS } from "@/server/domain/paymentRisk";

export interface SignatureValue { name: string; accept: boolean }
export const EMPTY_SIGNATURE: SignatureValue = { name: "", accept: false };
export const signatureReady = (v: SignatureValue) => v.accept && isFullName(v.name);

/** Lo que se acepta antes de pagar con un medio que permite contracargos: titular y casilla. */
export function SignatureBox({ value, onChange }: { value: SignatureValue; onChange: (v: SignatureValue) => void }) {
  return (
    <section className="card co__sec sig" aria-labelledby="sig-t">
      <h2 id="sig-t"><ShieldCheck size={18} aria-hidden="true" /> Confirma tu pago</h2>
      <label className="field">
        <span>Nombre y apellido del titular del medio de pago</span>
        <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} maxLength={80} autoComplete="cc-name" />
      </label>
      <label className="check-row">
        <input type="checkbox" checked={value.accept} onChange={(e) => onChange({ ...value, accept: e.target.checked })} />
        <span>{SIGNATURE_STATEMENTS.join(" ")}</span>
      </label>
      <p className="field__hint">Guardamos tu nombre, la fecha y la dirección IP con el pedido para evitar cobros que nadie reconoce.</p>
    </section>
  );
}
